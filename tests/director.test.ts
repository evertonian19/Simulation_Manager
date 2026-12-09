import { describe, expect, it } from 'vitest'
import { Director, HOLD, WIDE, pickShot } from '../src/components/arena/director'
import { champPositions } from '../src/components/battlemap/champs'
import { playGame } from './helpers'

describe('broadcast director', () => {
  const r = playGame('T1', 'GEN', 7)
  const kill = r.events.find((e) => e.type === 'kill' && e.t > 300)!
  it('looks at a kill three seconds before it happens', () => {
    const s = pickShot(r, kill.t - 3, champPositions(r, kill.t - 3))
    expect(s.zoom).toBeGreaterThan(0.5)
    expect(Math.hypot(s.cx - kill.x, s.cy - kill.y)).toBeLessThan(0.2)
  })
  it('shows the whole rift when nothing happens', () => {
    const quiet = 20
    expect(pickShot(r, quiet, champPositions(r, quiet)).key).toBe(WIDE.key)
  })
  it('is deterministic', () => {
    const a = new Director(), b = new Director(), out: string[][] = [[], []]
    for (let t = 200; t < 400; t += 0.5) { out[0].push(a.next(r, t, champPositions(r, t)).key); out[1].push(b.next(r, t, champPositions(r, t)).key) }
    expect(out[0]).toEqual(out[1])
  })
  it('keeps a shot for the hold time unless something more important comes up', () => {
    const d = new Director(), keys: { t: number; key: string; prio: number }[] = []
    for (let t = 200; t < 600; t += 0.5) { const s = d.next(r, t, champPositions(r, t)); keys.push({ t, key: s.key, prio: s.prio }) }
    let start = keys[0].t
    for (let i = 1; i < keys.length; i++) {
      if (keys[i].key === keys[i - 1].key) continue
      expect(keys[i].t - start >= HOLD || keys[i].prio > keys[i - 1].prio).toBe(true)
      start = keys[i].t
    }
  })
})
