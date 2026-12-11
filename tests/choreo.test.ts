import { describe, expect, it } from 'vitest'
import { champPositions } from '../src/components/battlemap/champs'
import { choreoOf } from '../src/components/arena/choreo'
import { MAX_SPEED } from '../src/engine/movement'
import { BASE, LANES, lanePaths } from '../src/engine/mapGeo'
import { playGame } from './helpers'

const games = [playGame('T1', 'GEN', 7), playGame('HLE', 'DK', 11)]
const at = (g: (typeof games)[number], i: number, t: number) => { const c = choreoOf(g); return [c.pos[i][2 * Math.round(t)], c.pos[i][2 * Math.round(t) + 1]] as [number, number] }
const distLane = (lane: (typeof LANES)[number], p: [number, number]) => {
  const pts = lanePaths[lane]; let best = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(p[0] - (ax + u * dx), p[1] - (ay + u * dy)))
  }
  return best
}

describe('screen choreography', () => {
  it('is deterministic', () => {
    const a = playGame('T1', 'GEN', 7)
    expect(Array.from(choreoOf(a).pos[3].slice(0, 400))).toEqual(Array.from(choreoOf(games[0]).pos[3].slice(0, 400)))
  })
  it('victims stand at the kill spot and most killers are there too', () => {
    for (const g of games) {
      const ch = choreoOf(g)
      let vOk = 0, vN = 0, kOk = 0, kN = 0
      for (const e of g.events.filter((x) => x.type === 'kill' && x.killer !== undefined && x.victim !== undefined)) {
        const t = Math.floor(e.t); if (t < 60) continue
        const K = ch.spot(e), f = g.frames[Math.min(g.frames.length - 1, Math.floor(t / 10))]
        const dv = Math.hypot(at(g, e.victim!, t)[0] - K[0], at(g, e.victim!, t)[1] - K[1]); vN++; if (dv < 0.06) vOk++
        if (!(t >= f.deadFrom[e.killer!] && t < f.respawnAt[e.killer!])) { kN++; if (Math.hypot(at(g, e.killer!, t)[0] - K[0], at(g, e.killer!, t)[1] - K[1]) < 0.06) kOk++ }
      }
      expect(vOk / vN).toBeGreaterThan(0.85)
      expect(kOk / kN).toBeGreaterThan(0.4)
    }
  })
  it('nobody outruns the move speed except through recalls, teleports and respawns', () => {
    for (const g of games) {
      const c = choreoOf(g); let fast = 0, steps = 0
      g.parts.forEach((_, i) => {
        for (let t = 1; t < c.length; t++) {
          const d = Math.hypot(c.pos[i][2 * t] - c.pos[i][2 * (t - 1)], c.pos[i][2 * t + 1] - c.pos[i][2 * (t - 1) + 1])
          if (d > 0.06) continue // a jump: recall, teleport, respawn
          steps++; if (d > MAX_SPEED * 1.6) fast++
        }
      })
      expect(fast / steps).toBeLessThan(0.01)
    }
  })
  it('laners keep to their lane between 2:00 and 12:00', () => {
    for (const g of games) {
      let near = 0, n = 0
      g.parts.forEach((p, i) => {
        if (p.role === 'JGL') return
        const lane = p.role === 'TOP' ? 'TOP' : p.role === 'MID' ? 'MID' : 'BOT'
        for (let t = 120; t <= 720; t += 5) { const f = g.frames[Math.floor(t / 10)]; if (t >= f.deadFrom[i] && t < f.respawnAt[i]) continue; n++; if (distLane(lane, at(g, i, t)) < 0.1) near++ }
      })
      expect(near / n).toBeGreaterThan(0.8)
    }
  })
  it('does not zig-zag: few sharp turns per minute', () => {
    for (const g of games) {
      const c = choreoOf(g); let turns = 0, minutes = 0
      g.parts.forEach((_, i) => {
        for (let t = 8; t < c.length - 8; t += 4) {
          const a = [c.pos[i][2 * t] - c.pos[i][2 * (t - 4)], c.pos[i][2 * t + 1] - c.pos[i][2 * (t - 4) + 1]], b = [c.pos[i][2 * (t + 4)] - c.pos[i][2 * t], c.pos[i][2 * (t + 4) + 1] - c.pos[i][2 * t + 1]]
          const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1])
          if (la > 0.03 && lb > 0.03 && la < 0.2 && lb < 0.2 && (a[0] * b[0] + a[1] * b[1]) / (la * lb) < -0.5) turns++
        }
        minutes += c.length / 60
      })
      expect(turns / minutes).toBeLessThan(0.6)
    }
  })
  it('a recall is channelled in place and ends at the fountain (no walking home)', () => {
    for (const g of games) {
      const c = choreoOf(g); let n = 0
      for (const rc of g.recalls ?? []) {
        const s = Math.ceil(rc.start) + 1, e = Math.floor(rc.end) - 1
        if (e - s < 3) continue
        const f = g.frames[Math.min(g.frames.length - 1, Math.floor(rc.start / 10))]
        if (rc.start >= f.deadFrom[rc.idx] && rc.start < f.respawnAt[rc.idx]) continue
        const a = [c.pos[rc.idx][2 * s], c.pos[rc.idx][2 * s + 1]], b = [c.pos[rc.idx][2 * e], c.pos[rc.idx][2 * e + 1]]
        if (Math.hypot(a[0] - BASE[g.parts[rc.idx].side][0], a[1] - BASE[g.parts[rc.idx].side][1]) < 0.15) continue // already home: no channel is shown
        n++
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.02) // stands still while channelling
        const after = [c.pos[rc.idx][2 * (e + 2)], c.pos[rc.idx][2 * (e + 2) + 1]]
        expect(Math.hypot(after[0] - BASE[g.parts[rc.idx].side][0], after[1] - BASE[g.parts[rc.idx].side][1])).toBeLessThan(0.14) // lands at the fountain
      }
      expect(n).toBeGreaterThan(10)
    }
  })
  it('champPositions follows the choreography', () => {
    const p = champPositions(games[0], 300)
    expect(Math.hypot(p[0][0] - at(games[0], 0, 300)[0], p[0][1] - at(games[0], 0, 300)[1])).toBeLessThan(1e-4)
  })
})
