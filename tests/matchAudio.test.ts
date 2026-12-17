import { describe, expect, it } from 'vitest'
import { cueOf, intensity } from '../src/audio/matchAudio'
import type { GameEvent, MatchResult } from '../src/engine/matchSim'

const ev = (o: Partial<GameEvent>): GameEvent => ({ t: 100, type: 'kill', side: 'blue', x: 0, y: 0, text: '', ...o })

describe('match audio cues', () => {
  it('first kill gets the first-blood cue, later kills the plain one', () => {
    expect(cueOf(ev({}), false)).toBe('first')
    expect(cueOf(ev({}), true)).toBe('kill')
  })
  it('multikills and shutdowns are louder cues', () => {
    expect(cueOf(ev({ rare: 'multikill' }), true)).toBe('multi')
    expect(cueOf(ev({ rare: 'shutdown' }), true)).toBe('ace')
  })
  it('objectives map to their own cues; items and quirks are silent', () => {
    expect(cueOf(ev({ type: 'baron' }), true)).toBe('baron')
    expect(cueOf(ev({ type: 'tower' }), true)).toBe('tower')
    expect(cueOf(ev({ type: 'item' }), true)).toBeNull()
    expect(cueOf(ev({ type: 'quirk' }), true)).toBeNull()
  })
  it('intensity follows recent kills only', () => {
    const r = { events: [ev({ t: 10 }), ev({ t: 100 }), ev({ t: 105 }), ev({ t: 110 })] } as unknown as MatchResult
    expect(intensity(r, 111)).toBeCloseTo(0.6)
    expect(intensity(r, 400)).toBe(0)
  })
})
