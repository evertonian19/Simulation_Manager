// Broadcast theme per competition: LCK events use the LCK look, international events use the Worlds look. Pure functions only.
import type { CalEvent, EventId } from '../engine/calendar'

export type BcTheme = 'lck' | 'intl'

const INTL: readonly EventId[] = ['firststand', 'msi', 'ewc', 'worlds']

export const themeOf = (id: EventId): BcTheme => (INTL.includes(id) ? 'intl' : 'lck')

/** Dev override: `?bc=lck` or `?bc=intl` in the URL forces a theme. */
export function themeOverride(search: string): BcTheme | null {
  const v = new URLSearchParams(search).get('bc')
  return v === 'lck' || v === 'intl' ? v : null
}

/** Big wordmark shown on the scoreboard and the opening. */
export const WORDMARK: Record<EventId, string> = {
  cup: 'LCK', firststand: 'FIRST STAND', regular1: 'LCK', roadmsi: 'LCK', roadewc: 'LCK', msi: 'MSI', ewc: 'EWC',
  kespa: 'LCK', regular2: 'LCK', playoffs: 'LCK', worlds: 'WORLDS', stove: 'LCK',
}

/** Chip text such as "LCK 2026 · 정규 1~2R · 3라운드" or "WORLDS 2026 · 8강". */
export function bcLabel(ev: Pick<CalEvent, 'id' | 'name'>, year: number, seriesLabel?: string): string {
  const head = `${WORDMARK[ev.id]} ${year}`
  const tail = ev.name === WORDMARK[ev.id] ? '' : ev.name
  return [head, tail, seriesLabel].filter(Boolean).join(' · ')
}
