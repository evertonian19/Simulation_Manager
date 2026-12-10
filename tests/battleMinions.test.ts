import { describe, expect, it } from 'vitest'
import { composition, minionsAt } from '../src/components/battlemap/minions'
import { lanePaths, LANES, BASE } from '../src/engine/mapGeo'
import { playGame } from './helpers'

const distToPath = (lane: (typeof LANES)[number], x: number, y: number) => {
  const pts = lanePaths[lane]
  let best = Infinity
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(x - (ax + u * dx), y - (ay + u * dy)))
  }
  return best
}

describe('battle map minions', () => {
  const r = playGame('T1', 'GEN', 7)
  it('no minions before the first wave at 1:05', () => {
    expect(minionsAt(r, 30)).toHaveLength(0)
    expect(minionsAt(r, 64)).toHaveLength(0)
  })
  it('the first wave appears at 1:05: six minions per side and lane, all walking', () => {
    const m = minionsAt(r, 66)
    expect(m).toHaveLength(36)
    expect(m.every((x) => x.walking)).toBe(true)
  })
  it('walking minions keep to the lane and march away from their base', () => {
    const dist = (t: number) => {
      const m = minionsAt(r, t).filter((x) => x.lane === 'MID' && x.side === 'blue')
      return m.reduce((a, x) => a + Math.hypot(x.x - BASE.blue[0], x.y - BASE.blue[1]), 0) / m.length
    }
    expect(dist(75)).toBeGreaterThan(dist(67))
    expect(dist(82)).toBeGreaterThan(dist(75))
    for (const x of minionsAt(r, 75)) expect(distToPath(x.lane, x.x, x.y)).toBeLessThan(0.02)
  })
  it('a pile never holds more than the simulation does, and it is not the whole backlog', () => {
    for (const t of [90, 200, 400, 600]) {
      const f = r.frames[Math.floor(t / 10)], m = minionsAt(r, t).filter((x) => !x.walking)
      LANES.forEach((lane, li) => {
        expect(m.filter((x) => x.lane === lane && x.side === 'blue').length).toBeLessThanOrEqual(Math.ceil(f.waves[li][1]) + 1)
        expect(m.filter((x) => x.lane === lane && x.side === 'red').length).toBeLessThanOrEqual(Math.ceil(f.waves[li][2]) + 1)
      })
    }
  })
  it('a wave dies off: the fighting minions of a lane keep changing and are few just before the next wave', () => {
    const count = (t: number) => minionsAt(r, t).filter((x) => !x.walking && x.lane === 'MID').length
    const counts = Array.from({ length: 30 }, (_, i) => count(300 + i * 5))
    expect(Math.max(...counts)).toBeGreaterThan(Math.min(...counts) + 4)
    expect(Math.max(...counts)).toBeLessThanOrEqual(32)
  })
  it('a wave is 3 melee + 3 casters, plus a cannon when it has one', () => {
    expect(composition(6)).toEqual(['melee', 'melee', 'melee', 'caster', 'caster', 'caster'])
    expect(composition(7).at(-1)).toBe('cannon')
  })
})
