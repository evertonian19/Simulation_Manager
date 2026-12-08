import { describe, expect, it } from 'vitest'
import { objTimers, OBJ } from '../src/engine/objTimers'
import type { GameEvent, MatchResult } from '../src/engine/matchSim'

const ev = (t: number, type: GameEvent['type'], side: 'blue' | 'red', text = ''): GameEvent => ({ t, type, side, x: 0, y: 0, text })
const frame = (g: number[], grubs = [0, 0], heralds = [0, 0]) => ({ teamGold: g, grubs, heralds }) as unknown as MatchResult['frames'][number]
const mk = (events: GameEvent[], frames = Array.from({ length: 200 }, () => frame([0, 0]))): MatchResult => ({ events, frames, dragonOrder: ['화염', '대지', '바다', '바람'] }) as unknown as MatchResult

describe('objective timers', () => {
  it('first drake is up at 5:00 with the first element', () => {
    const d = objTimers(mk([]), 100).dragon!
    expect(d).toMatchObject({ kind: 'dragon', drake: '화염', at: 300, left: 200 })
  })
  it('drake respawns 5:00 after a kill and takes the next element', () => {
    const d = objTimers(mk([ev(330, 'dragon', 'blue', '블루, 화염 드래곤 처치 [1]')]), 400).dragon!
    expect(d).toMatchObject({ kind: 'dragon', drake: '대지', at: 630, left: 230 })
  })
  it('soul switches the slot to the elder, 6:00 after the fourth drake; soul line is not a kill', () => {
    const kills = [0, 1, 2, 3].map((i) => ev(300 + i * 300, 'dragon', 'blue', '드래곤 처치'))
    const soul = ev(1501, 'dragon', 'blue', '블루, 드래곤 영혼 획득!')
    const d = objTimers(mk([...kills, soul]), 1600).dragon!
    expect(d).toMatchObject({ kind: 'elder', at: 1200 + 360 })
    const afterElder = objTimers(mk([...kills, soul, ev(1700, 'elder', 'red')]), 1800).dragon!
    expect(afterElder.at).toBe(1700 + OBJ.elderGap)
  })
  it('top slot goes grubs, herald, baron and baron returns 6:00 after a kill', () => {
    const r = mk([])
    expect(objTimers(r, 100).top).toMatchObject({ kind: 'grub', at: 480, left: 380 })
    const frames = Array.from({ length: 200 }, () => frame([0, 0], [2, 1]))
    expect(objTimers(mk([], frames), 600).top).toMatchObject({ kind: 'herald', at: 900 })
    const taken = Array.from({ length: 200 }, () => frame([0, 0], [2, 1], [1, 0]))
    expect(objTimers(mk([], taken), 1000).top).toMatchObject({ kind: 'baron', at: 1200 })
    expect(objTimers(mk([ev(1300, 'baron', 'blue')], taken), 1400).top).toMatchObject({ kind: 'baron', at: 1660 })
  })
  it('baron buff lasts 3:00 with a power play figure; elder 2:30', () => {
    const frames = Array.from({ length: 200 }, (_, i) => frame([i <= 130 ? 50000 : 56000, 50000]))
    const b = objTimers(mk([ev(1300, 'baron', 'blue')], frames), 1400).buffs
    expect(b).toHaveLength(1)
    expect(b[0]).toMatchObject({ side: 'blue', kind: 'baron', left: 80, len: 180, powerPlay: 6000 })
    expect(objTimers(mk([ev(1300, 'baron', 'blue')], frames), 1481).buffs).toHaveLength(0)
    expect(objTimers(mk([ev(1000, 'elder', 'red')], frames), 1149).buffs[0].left).toBe(1)
  })
})
