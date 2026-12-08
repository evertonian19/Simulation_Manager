import { SEASON } from '../data'
import { activeEvent, allSeries } from '../engine/calendar'
import { useGame } from '../store/gameStore'
import { bcLabel, themeOf, themeOverride, WORDMARK, type BcTheme } from './broadcast'

/** Theme, wordmark and chip label for the competition that is being played right now. */
export function useBcTheme(): { theme: BcTheme; wordmark: string; label: string } {
  const { season, year, live } = useGame()
  const ev = season ? activeEvent(season.cal) : null
  const series = season && live ? allSeries(season.cal).find((s) => s.id === live.seriesId) : undefined
  const theme = themeOverride(typeof window === 'undefined' ? '' : window.location.search) ?? (ev ? themeOf(ev.id) : 'lck')
  return {
    theme,
    wordmark: ev ? WORDMARK[ev.id] : 'LCK',
    label: ev ? bcLabel(ev, SEASON + year, series?.label) : `LCK ${SEASON + year}`,
  }
}
