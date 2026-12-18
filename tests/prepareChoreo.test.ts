import { describe, expect, it } from 'vitest'
import { choreoOf, prepareChoreo } from '../src/components/arena/choreo'
import { playGame } from './helpers'

describe('prepareChoreo', () => {
  it('resolves and leaves a cached choreography (main-thread fallback without Worker)', async () => {
    const r = playGame('T1', 'GEN', 7)
    await prepareChoreo(r)
    const a = choreoOf(r)
    expect(choreoOf(r)).toBe(a)
    expect(a.pos).toHaveLength(10)
    expect(a.length).toBe(a.pos[0].length / 2)
  }, 60000)
})
