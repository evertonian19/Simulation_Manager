import { describe, expect, it } from 'vitest'
import { bcLabel, themeOf, themeOverride, WORDMARK } from '../src/theme/broadcast'
import type { EventId } from '../src/engine/calendar'

describe('broadcast theme', () => {
  it('maps international events to intl and LCK events to lck', () => {
    for (const id of ['firststand', 'msi', 'ewc', 'worlds'] as EventId[]) expect(themeOf(id)).toBe('intl')
    for (const id of ['cup', 'regular1', 'roadmsi', 'roadewc', 'kespa', 'regular2', 'playoffs', 'stove'] as EventId[]) expect(themeOf(id)).toBe('lck')
  })
  it('reads the ?bc= override only for valid values', () => {
    expect(themeOverride('?bc=intl')).toBe('intl')
    expect(themeOverride('?bc=lck')).toBe('lck')
    expect(themeOverride('?bc=x')).toBeNull()
    expect(themeOverride('')).toBeNull()
  })
  it('builds the chip label', () => {
    expect(bcLabel({ id: 'worlds', name: '월즈' }, 2026, '8강')).toBe('WORLDS 2026 · 월즈 · 8강')
    expect(bcLabel({ id: 'cup', name: 'LCK' }, 2026)).toBe('LCK 2026')
    expect(WORDMARK.msi).toBe('MSI')
  })
})
