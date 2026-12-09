// The broadcast director: decides where the camera looks. Pure functions over the finished match, so it can look ahead:
// the camera leaves for a kill, an objective or a tower fight a few seconds before it happens.
import type { XY } from '../../engine/mapGeo'
import type { EventType, GameEvent, MatchResult } from '../../engine/matchSim'

export interface Shot { cx: number; cy: number; /** 0 = whole rift, 1 = close on the fight */ zoom: number; reason: string; /** higher interrupts a running shot */ prio: number; key: string }

export const WIDE: Shot = { cx: 0.5, cy: 0.52, zoom: 0, reason: '전체 시야', prio: 0, key: 'wide' }
export const LEAD = 3, LOOK = 6, HOLD = 4

const EPIC: EventType[] = ['dragon', 'baron', 'elder', 'herald', 'grubs']
const STRUCT: EventType[] = ['tower', 'inhib', 'nexus']
const label = (e: GameEvent): { reason: string; prio: number; zoom: number } | null => {
  if (e.type === 'kill') return { reason: '킬', prio: e.big ? 7 : 6, zoom: 0.85 }
  if (EPIC.includes(e.type)) return { reason: e.type === 'baron' ? '내셔 남작' : e.type === 'elder' ? '장로 드래곤' : e.type === 'dragon' ? '드래곤' : e.type === 'herald' ? '협곡의 전령' : '공허 유충', prio: 8, zoom: 0.7 }
  if (STRUCT.includes(e.type)) return { reason: '구조물 파괴', prio: 5, zoom: 0.75 }
  if (e.type === 'tp') return { reason: '순간이동', prio: 4, zoom: 0.7 }
  if (e.big) return { reason: '한타', prio: 6, zoom: 0.8 }
  return null
}

/** Best shot for game time t, ignoring what the camera showed before. */
export function pickShot(r: MatchResult, t: number, pos: XY[]): Shot {
  let best: (Shot & { dt: number }) | null = null
  for (const e of r.events) {
    if (e.t < t - LEAD || e.t > t + LOOK) continue
    const l = label(e); if (!l) continue
    const dt = Math.abs(e.t - t)
    if (!best || l.prio > best.prio || (l.prio === best.prio && dt < best.dt)) best = { cx: e.x, cy: e.y, zoom: l.zoom, reason: l.reason, prio: l.prio, key: `${e.type}@${e.t}`, dt }
  }
  if (best) return best
  // otherwise the busiest skirmish: champions of both teams close together
  let bestN = 0, at: XY = [0.5, 0.5]
  pos.forEach((p, i) => {
    const near = pos.filter((q, j) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.09 && (j === i || r.parts[j].side !== r.parts[i].side || true))
    const sides = new Set(near.map((q) => r.parts[pos.indexOf(q)].side))
    if (sides.size === 2 && near.length > bestN) { bestN = near.length; at = [near.reduce((a, q) => a + q[0], 0) / near.length, near.reduce((a, q) => a + q[1], 0) / near.length] }
  })
  if (bestN >= 3) return { cx: at[0], cy: at[1], zoom: 0.65, reason: '교전', prio: 3, key: `fight${Math.round(at[0] * 20)}${Math.round(at[1] * 20)}` }
  return WIDE
}

/** Keeps a shot for at least HOLD seconds unless something more important comes up; a jump in time resets it. */
export class Director {
  private cur: Shot = WIDE
  private since = -99
  private lastT = 0
  next(r: MatchResult, t: number, pos: XY[]): Shot {
    if (t < this.lastT || t - this.lastT > 15) this.since = -99
    this.lastT = t
    const cand = pickShot(r, t, pos)
    const hold = t - this.since < HOLD
    if (cand.key !== this.cur.key && (!hold || cand.prio > this.cur.prio)) { this.cur = cand; this.since = t }
    return this.cur
  }
}
