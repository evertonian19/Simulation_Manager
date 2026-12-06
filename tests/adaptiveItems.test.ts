import { describe, it, expect } from 'vitest'
import { CHAMPIONS, CHAMP_BY_ID } from '../src/data'
import { ITEMS, adaptBuild, buildFor, physicalShare } from '../src/engine/items'

const withDmg = (d: 'AD' | 'AP' | 'MIXED') => CHAMPIONS.filter((c) => c.dmg === d).slice(0, 5)
const MR_ONLY = [6664, 4401, 2504, 3065, 3156, 3102, 3814, 3111], ARMOR_ONLY = [3075, 3143, 3110, 3047, 6333, 3742, 3068]
const tank = CHAMP_BY_ID['Ornn'] ?? CHAMPIONS.find((c) => c.tags[0] === 'Tank')!

describe('items follow the enemy comp', () => {
  it('against five AD champions a tank buys no magic-resist-only item and gets Plated Steelcaps', () => {
    const foes = withDmg('AD')
    expect(physicalShare(foes)).toBe(1)
    const b = adaptBuild([6664, 3111, 3084, 2504, 3065, 6665], foes)
    for (const id of b) expect(MR_ONLY, String(id)).not.toContain(id)
    expect(b).toContain(3047)
  })
  it('against five AP champions it buys no armor-only item', () => {
    const b = adaptBuild([3075, 3047, 3084, 3143, 3110, 6665], withDmg('AP'))
    for (const id of b) expect(ARMOR_ONLY, String(id)).not.toContain(id)
    expect(b).toContain(3111)
  })
  it('a mixed comp keeps the standard build, and every build stays six unique known items', () => {
    const mixed = [...withDmg('AD').slice(0, 2), ...withDmg('AP').slice(0, 2), withDmg('MIXED')[0]]
    const std = buildFor(tank, 'TOP')
    expect(adaptBuild(std, mixed)).toEqual(std)
    for (const foes of [withDmg('AD'), withDmg('AP')]) {
      const b = adaptBuild(std, foes)
      expect(b.length).toBe(std.length)
      expect(new Set(b).size).toBe(b.length)
      for (const id of b) expect(ITEMS[id]).toBeDefined()
    }
  })
})
