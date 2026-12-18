// Screen-only choreography: rebuilds every champion's walk for the 3D view and the corner map from the *recorded* game (events, recalls, wards, waves, camps).
// The simulation's own positions decide fights, so they are untouched; this layer only decides what the viewer sees between and around those records.
// Laners stand behind their wave outside tower range, junglers clear camps in order, the team groups on one lane in the mid game (and stays there),
// and everything that is recorded with a place and a time (kills, objectives, towers, recalls, teleports, wards) is attended on time, walking there at real speed.
import { BASE, CAMPS, LANES, lanePos, route as routeRaw, towerP, type Lane, type XY } from '../../engine/mapGeo'
import type { GameEvent, MatchResult } from '../../engine/matchSim'
import { speedOf } from '../../engine/movement'

type Side = 'blue' | 'red'
type Role = 'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP'
const LANE_OF: Record<Role, Lane | null> = { TOP: 'TOP', JGL: null, MID: 'MID', ADC: 'BOT', SUP: 'BOT' }
const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1 }
const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1])
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** Seconds into the game when the mid game begins: the first tower has fallen for a while, or 14:00. */
const MACRO_AT = 840
const HOLD_LANE = 45 // the team keeps its chosen lane at least this long
const RETARGET = 0.035 // a stand-by spot must move this far before the walk is planned again
const PASSES = 2 // extra passes that re-aim kills at where the victim really stands (each one costs a full walk of the game)

interface Stop {
  /** Be here by this time. */
  deadline: number
  at: XY | 'recall'
  /** Stay until this time. */
  until: number
  /** Must stay (recall / teleport channel); a locked stop is never cut short. */
  lock?: boolean
  /** Appears here when the stop ends (teleport destination, fountain after a recall). */
  jumpTo?: XY | 'base'
  /** Skipped when it is too far to reach in time without leaving the lane for long (ward trips). */
  optional?: boolean
  /** Skipped when it is farther than this many seconds away: the simulation places kills where it likes, so a kill across the map is simply not attended. */
  maxTravel?: number
  /** A victim has to be at his own death spot: it wins over every other stop that is due. */
  prio?: boolean
}

export interface Choreo {
  /** x,y per second for every player. */
  pos: Float32Array[]
  length: number
  /** Where an event is shown: kills happen where the victim stands on screen, everything else at its recorded place. */
  spot(e: GameEvent): XY
}
const cache = new WeakMap<MatchResult, Choreo>()

const fountain = (r: MatchResult, i: number): XY => {
  const p = r.parts[i], b = BASE[p.side], n = i % 5
  return [b[0] + (n - 2) * 0.028 + (p.side === 'blue' ? 0.02 : -0.02), b[1] + (p.side === 'blue' ? -0.05 : 0.05)]
}

/** Point on a lane at progress p, shifted sideways by `perp` (map units). */
function laneAt(lane: Lane, p: number, perp = 0): XY {
  const a = lanePos(lane, Math.max(0, p - 0.004)), b = lanePos(lane, Math.min(1, p + 0.004)), c = lanePos(lane, p)
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1
  return [c[0] - (dy / len) * perp, c[1] + (dx / len) * perp]
}

const wrap = (pos: Float32Array[], spots: Map<GameEvent, XY>): Choreo => ({ pos, length: pos[0].length / 2, spot: (e) => spots.get(e) ?? [e.x, e.y] })

export function choreoOf(r: MatchResult): Choreo {
  const hit = cache.get(r); if (hit) return hit
  const raw = buildChoreo(r), out = wrap(raw.pos, raw.spots); cache.set(r, out); return out
}

/** The same build, run in a worker so the page keeps animating (the first build takes seconds). Resolves when `choreoOf(r)` is instant; falls back to the main thread without Worker support. */
export function prepareChoreo(r: MatchResult): Promise<void> {
  if (cache.has(r)) return Promise.resolve()
  return new Promise((resolve) => {
    const sync = () => { choreoOf(r); resolve() }
    if (typeof Worker === 'undefined') { setTimeout(sync, 0); return }
    try {
      const w = new Worker(new URL('./choreoWorker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (m: MessageEvent<{ pos: Float32Array[]; spots: [number, number, number][] }>) => {
        const spots = new Map<GameEvent, XY>(); for (const [i, x, y] of m.data.spots) spots.set(r.events[i], [x, y])
        cache.set(r, wrap(m.data.pos, spots)); w.terminate(); resolve()
      }
      w.onerror = () => { w.terminate(); sync() }
      w.postMessage(r)
    } catch { sync() }
  })
}

export function buildChoreoForWorker(r: MatchResult) {
  const raw = buildChoreo(r), idx = new Map(r.events.map((e, i) => [e, i] as const))
  return { pos: raw.pos, spots: [...raw.spots].map(([e, xy]) => [idx.get(e) as number, xy[0], xy[1]] as [number, number, number]) }
}

function buildChoreo(r: MatchResult): { pos: Float32Array[]; spots: Map<GameEvent, XY> } {
  // route planning dominates the cost and the same trips repeat (every pass, every player on the same lane): plan once per pair of 1/40-wide cells
  const memo = new Map<number, XY[]>(), Q = 40, cell = (p: XY) => Math.min(Q - 1, Math.max(0, Math.floor(p[0] * Q))) * Q + Math.min(Q - 1, Math.max(0, Math.floor(p[1] * Q)))
  const route = (a: XY, b: XY): XY[] => {
    const key = cell(a) * Q * Q + cell(b)
    let path = memo.get(key)
    if (!path) { path = routeRaw(a, b); memo.set(key, path) }
    return path.length > 1 ? [a, ...path.slice(1)] : path
  }
  const T = Math.ceil(r.frames[r.frames.length - 1].t)
  const frameAt = (t: number) => r.frames[Math.min(r.frames.length - 1, Math.max(0, Math.floor(t / 10)))]
  const front = (li: number, t: number) => {
    const k = Math.min(r.frames.length - 1, Math.floor(t / 10)), a = r.frames[k], b = r.frames[Math.min(r.frames.length - 1, k + 1)]
    return lerp(a.waves[li][0], b.waves[li][0], b.t === a.t ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1))
  }
  const firstTower = r.events.find((e) => e.type === 'tower')?.t ?? 1e9
  const macroAt = Math.min(MACRO_AT, firstTower + 45)

  // ---- who stands where in the mid game: one lane per side, held for a while ----
  const group: Record<Side, Lane[]> = { blue: [], red: [] }
  for (const side of ['blue', 'red'] as const) {
    let cur = 1, since = -999
    for (let t = 0; t <= T; t++) {
      const f = frameAt(t), enemy: Side = side === 'blue' ? 'red' : 'blue'
      const score = (li: number) => f.towerDown[enemy][li] * 0.9 + (side === 'blue' ? f.waves[li][0] : 1 - f.waves[li][0]) * 1.2 + (li === 1 ? 0.15 : 0)
      let best = cur
      for (let li = 0; li < 3; li++) if (score(li) > score(best)) best = li
      if (best !== cur && t - since >= HOLD_LANE && score(best) > score(cur) + 0.2) { cur = best; since = t }
      else if (since < 0) since = t
      group[side].push(LANES[cur])
    }
  }

  /** Where this player stands by when nothing recorded asks for him: his lane in the laning phase, the group lane afterwards. */
  const standBy = (i: number, t: number): XY => {
    const p = r.parts[i], side = p.side, role = p.role as Role, f = frameAt(t), enemy: Side = side === 'blue' ? 'red' : 'blue'
    const macro = t >= macroAt
    let lane = LANE_OF[role], spread = 0
    if (macro) {
      const g = group[side][Math.min(T, Math.floor(t))]
      // top keeps its own lane (split push) unless the team plays there; everybody else is with the group
      if (role !== 'TOP' || g === 'TOP') lane = g
      spread = ((role === 'TOP' ? -2 : role === 'JGL' ? -1 : role === 'MID' ? 0 : role === 'ADC' ? 1 : 2)) * 0.011
    }
    if (!lane) lane = 'MID'
    const li = LANES.indexOf(lane), dir = side === 'blue' ? -1 : 1
    const fr = t < 62 ? (side === 'blue' ? 0.44 : 0.56) : front(li, t)
    const own = f.towerDown[side][li], theirs = f.towerDown[enemy][li]
    // never closer to a standing enemy tower than 0.05 of the lane; if the last one is gone, the lane is open up to the base
    const limitEnemy = theirs >= 3 ? 0.93 : towerP(enemy, lane, theirs) + (side === 'blue' ? -0.05 : 0.05)
    const limitOwn = own >= 3 ? 0.07 : towerP(side, lane, Math.min(2, own)) + (side === 'blue' ? 0.02 : -0.02)
    const off = macro ? 0.045 : 0.03
    let pp = fr + dir * off + (role === 'ADC' ? dir * 0.007 : role === 'SUP' ? -dir * 0.008 : 0)
    pp = side === 'blue' ? clamp(pp, limitOwn, limitEnemy) : clamp(pp, limitEnemy, limitOwn)
    // a slow, small to-and-fro along the lane while waiting (kiting the wave), never a random wiggle
    const sway = (t >= 62 ? Math.sin(t * 0.38 + i * 1.7) * 0.006 : 0)
    const perp = (role === 'SUP' ? 0.012 : role === 'ADC' && lane === 'BOT' ? -0.008 : 0) + (macro ? spread : 0)
    return laneAt(lane, clamp(pp + sway, 0.05, 0.95), perp)
  }

  // ---- recorded places and times each player has to attend ----
  const stops: Stop[][] = r.parts.map(() => [])
  const killEvents: GameEvent[] = []
  const ring = (i: number, t: number, c: XY, rad = 0.02): XY => { const a = hash(i, t) * Math.PI, d = rad * (0.4 + 0.6 * Math.abs(hash(t, i))); return [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d] }
  const sideIdx = (s: Side) => (s === 'blue' ? [0, 1, 2, 3, 4] : [5, 6, 7, 8, 9])
  const laneRoles = (lane: Lane | undefined, side: Side) => sideIdx(side).filter((i) => (lane ? LANE_OF[r.parts[i].role as Role] === lane : true))
  for (const e of r.events as GameEvent[]) {
    if (e.type === 'kill') {
      if (e.victim !== undefined) killEvents.push(e)
    } else if (['dragon', 'baron', 'elder', 'herald', 'grubs'].includes(e.type)) {
      // before the mid game the lanes that have no business at the pit stay on their wave
      const roles: Role[] = e.t >= macroAt || e.type === 'baron' || e.type === 'elder' ? ['TOP', 'JGL', 'MID', 'ADC', 'SUP'] : e.type === 'dragon' ? (e.t >= 480 ? ['JGL', 'MID', 'ADC', 'SUP'] : ['JGL', 'ADC', 'SUP']) : ['JGL', 'TOP', 'MID']
      for (const i of sideIdx(e.side)) if (roles.includes(r.parts[i].role as Role)) stops[i].push({ deadline: e.t - 3, at: ring(i, e.t, [e.x, e.y], 0.03), until: e.t + 6 })
    } else if (e.type === 'tower' || e.type === 'inhib' || e.type === 'nexus') {
      const who = e.type === 'tower' && e.lane ? laneRoles(e.lane, e.side) : sideIdx(e.side)
      const toward: XY = BASE[e.side]
      for (const i of who) {
        const c: XY = [e.x + (toward[0] - e.x) * 0.1, e.y + (toward[1] - e.y) * 0.1]
        stops[i].push({ deadline: e.t - 2, at: ring(i, e.t, c, 0.02), until: e.t + 4 })
      }
    } else if (e.type === 'tp' && e.killer !== undefined && e.from && e.dur !== undefined) {
      stops[e.killer].push({ deadline: e.t, at: e.from, until: e.t + e.dur, lock: true, jumpTo: [e.x, e.y] })
    }
  }
  for (const rc of r.recalls ?? []) stops[rc.idx].push({ deadline: rc.start, at: 'recall', until: rc.end, lock: true, jumpTo: 'base' })
  for (const w of r.wards ?? []) stops[w.idx].push({ deadline: w.t0, at: w.at, until: w.t0 + 2, optional: true })

  // junglers clear camps in the order the game cleared them: a camp whose respawn time jumps between two frames was taken in between
  const camps: { t: number; c: number }[][] = [[], []]
  for (let k = 1; k < r.frames.length; k++) {
    const a = r.frames[k - 1], b = r.frames[k]
    CAMPS.forEach((c, ci) => {
      if (b.campUp[ci] > a.campUp[ci] + 1 && b.campUp[ci] > b.t) {
        const side = c.side ?? (dist(c.pos, BASE.blue) < dist(c.pos, BASE.red) ? 'blue' : 'red')
        camps[side === 'blue' ? 0 : 1].push({ t: (a.t + b.t) / 2, c: ci })
      }
    })
  }
  const jungler = (s: Side) => (s === 'blue' ? 1 : 6)
  ;(['blue', 'red'] as const).forEach((s, si) => { for (const cc of camps[si]) stops[jungler(s)].push({ deadline: cc.t, at: ring(cc.c, 7, CAMPS[cc.c].pos, 0.012), until: cc.t + 5, optional: false }) })

  for (const l of stops) l.sort((a, b) => a.deadline - b.deadline || a.until - b.until)

  // ---- walk each player through the game, second by second ----
  const run = (stops: Stop[][]): Float32Array[] => {
  const pos: Float32Array[] = r.parts.map(() => new Float32Array(2 * (T + 1)))
  r.parts.forEach((p, i) => {
    const role = p.role as Role
    let cur: XY = fountain(r, i), path: XY[] = [], target: XY | null = null, si = 0, committedStop: Stop | null = null, recallAt: XY | null = null
    const done = new Set<Stop>(), appliedJump = new Set<Stop>(), lockList = stops[i].filter((x) => x.lock && x.jumpTo)
    let planned = -99, tNow = 0
    const walk = (to: XY, speed: number) => {
      // planning a route is the costly step: re-plan when the goal has really moved (and not more often than every 3 s), otherwise keep walking the old route
      const moved = !target || dist(target, to) > RETARGET, stuck = path.length === 0 && dist(cur, to) > 0.012
      if ((moved || stuck) && (!target || tNow - planned >= 3 || dist(target, to) > 0.12)) { target = to; path = route(cur, to).slice(1); planned = tNow }
      else if (stuck) path = [to] // between plans: walk straight at the goal
      else target = to
      let left = speed
      while (left > 1e-6 && path.length) {
        const q = path[0], d = dist(cur, q)
        if (d <= left) { cur = q; left -= d; path.shift() } else { cur = [cur[0] + ((q[0] - cur[0]) / d) * left, cur[1] + ((q[1] - cur[1]) / d) * left]; left = 0 }
      }
      if (!path.length && dist(cur, to) < speed) cur = to // arrived: follow a slowly moving stand-by spot exactly
    }
    // route lengths are the expensive part: reuse one per stop until he has moved on or it is about to matter
    const ttCache = new Map<Stop, { x: number; y: number; at: number; tt: number }>()
    const travelTime = (s: Stop, to: XY, v: number, t: number) => {
      const c = ttCache.get(s), rest = s.deadline - t
      if (c) { const left = c.tt - (t - c.at); if (dist([c.x, c.y], cur) < 0.025 && (rest > left + 25 || t - c.at < 3)) return Math.max(0, left) }
      let d = 0, a = cur; for (const q of route(cur, to)) { d += dist(a, q); a = q }
      const tt = d / v; ttCache.set(s, { x: cur[0], y: cur[1], at: t, tt }); return tt
    }

    for (let t = 0; t <= T; t++) {
      const f = frameAt(t), g = r.frames[Math.min(r.frames.length - 1, Math.floor(t / 10) + 1)]
      const dead = (t >= f.deadFrom[i] && t < f.respawnAt[i]) || (t >= g.deadFrom[i] && t < g.respawnAt[i])
      const v = speedOf(role, t); tNow = t
      // stops that are over: a recall or teleport that has ended always lands (fountain / destination), even if an earlier stop still holds the list head
      for (const s0 of lockList) {
        if (s0.until >= t || appliedJump.has(s0)) continue
        appliedJump.add(s0)
        if (!dead && s0.jumpTo) { cur = s0.jumpTo === 'base' ? fountain(r, i) : s0.jumpTo; path = []; target = null; committedStop = null; recallAt = null }
      }
      while (si < stops[i].length && stops[i][si].until < t) { if (committedStop === stops[i][si]) { committedStop = null; recallAt = null } si++ }
      if (dead) { cur = fountain(r, i); path = []; target = null; committedStop = null; pos[i][2 * t] = cur[0]; pos[i][2 * t + 1] = cur[1]; continue }
      // which recorded place is due now: a locked one first, then the earliest deadline among those not yet reached; a place already visited is never walked back to
      let pick: { s: Stop; at: XY; tt: number } | null = null, dwell: { s: Stop; at: XY } | null = null
      for (let k = si; k < stops[i].length; k++) {
        const s = stops[i][k]
        if (s.deadline - t > 90) break
        if (s.until < t || done.has(s)) continue
        let at: XY
        if (s.at === 'recall') {
          // a recall is channelled on the spot where he stands when it starts: no walking towards the base first
          if (t < s.deadline) continue
          if (!recallAt) { if (dist(cur, BASE[p.side]) < 0.15) { done.add(s); continue } recallAt = cur } // already at home: nothing to recall from
          at = recallAt
        } else at = s.at
        const here = dist(cur, at) < 0.012
        if (here) { if (!s.lock) done.add(s); if (!dwell || s.lock) dwell = { s, at }; continue }
        const tt = travelTime(s, at, v, t), due = committedStop === s || t >= s.deadline - tt - 1
        if (s.maxTravel !== undefined && committedStop !== s && tt > s.maxTravel) { done.add(s); continue }
        if (!due) continue
        if (s.optional && committedStop !== s && tt > 20) { done.add(s); continue }
        if (s.maxTravel !== undefined && committedStop !== s && tt > s.maxTravel) { done.add(s); continue }
        const rank = (x: Stop) => (x.lock ? 2 : x.prio ? 1 : 0)
        if (!pick || rank(s) > rank(pick.s) || (rank(s) === rank(pick.s) && s.deadline < pick.s.deadline)) pick = { s, at, tt }
      }
      let moved = false
      if (pick && !(dwell?.s.lock)) {
        committedStop = pick.s
        const need = pick.tt / Math.max(1, pick.s.deadline - t), boost = clamp(need, 1, 1.5)
        walk(pick.at, v * boost); moved = true
      } else if (dwell) {
        if (dwell.s.lock) cur = dwell.at
        path = []; target = null; moved = true
      }
      if (!moved) {
        const dest = role === 'JGL' && t < macroAt ? jungleStand(i, t) : standBy(i, t)
        walk(dest, v)
      }
      pos[i][2 * t] = cur[0]; pos[i][2 * t + 1] = cur[1]
    }
    // a light 3-tap smoothing rounds the corners of the route; jumps (recall, teleport, respawn) are left alone
    const a = pos[i], c = new Float32Array(a)
    for (let t = 1; t < T; t++) {
      const x0 = c[2 * (t - 1)], y0 = c[2 * (t - 1) + 1], x1 = c[2 * t], y1 = c[2 * t + 1], x2 = c[2 * (t + 1)], y2 = c[2 * (t + 1) + 1]
      if (Math.hypot(x1 - x0, y1 - y0) > 0.04 || Math.hypot(x2 - x1, y2 - y1) > 0.04) continue
      a[2 * t] = (x0 + 2 * x1 + x2) / 4; a[2 * t + 1] = (y0 + 2 * y1 + y2) / 4
    }
  })
  return pos
  }

  /** Junglers wait at the next camp they will clear (or in their own jungle's middle before the first one). */
  function jungleStand(i: number, t: number): XY {
    const side = r.parts[i].side, list = stops[i]
    const next = list.find((s) => s.until >= t && s.at !== 'recall' && !s.optional && s.deadline - t < 70)
    if (next && next.at !== 'recall') return next.at
    return side === 'blue' ? [0.3, 0.6] : [0.7, 0.4]
  }
  // pass 1: everything except kills; the victim's place at the kill is where he stands in this pass
  const first = run(stops)
  const standAt = (i: number, t: number): XY => { let k = Math.max(0, Math.min(T, Math.round(t))); const f = frameAt(k); if (k >= f.deadFrom[i] && k < f.respawnAt[i]) k = Math.max(0, Math.round(f.deadFrom[i]) - 2); return [first[i][2 * k], first[i][2 * k + 1]] }
  const spots = new Map<GameEvent, XY>()
  let pos = first, where = standAt
  for (let pass = 0; pass < PASSES; pass++) {
    const withKills: Stop[][] = stops.map((l) => [...l])
    for (const e of killEvents) {
      const v = e.victim as number, K = where(v, e.t - 1)
      spots.set(e, K)
      withKills[v].push({ deadline: e.t, at: K, until: e.t + 1, prio: true })
      for (const i of [e.killer, ...(e.assists ?? [])]) if (i !== undefined) withKills[i].push({ deadline: e.t, at: ring(i, e.t, K), until: e.t + 3.5, maxTravel: i === e.killer ? 40 : 25 })
    }
    for (const l of withKills) l.sort((a, b) => a.deadline - b.deadline || a.until - b.until)
    pos = run(withKills)
    const prev = pos
    where = (i, t) => { let k = Math.max(0, Math.min(T, Math.round(t))); const f = frameAt(k); if (k >= f.deadFrom[i] && k < f.respawnAt[i]) k = Math.max(0, Math.round(f.deadFrom[i]) - 2); return [prev[i][2 * k], prev[i][2 * k + 1]] }
  }
  return { pos, spots }
}
