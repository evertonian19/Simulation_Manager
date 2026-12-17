import { DraftScreen } from './screens/Draft'
import { Academy } from './screens/Academy'
import { Dashboard } from './screens/Dashboard'
import { MatchScreen } from './screens/Match'
import { MetaReport } from './screens/MetaReport'
import { PostMatch } from './screens/PostMatch'
import { Fixtures } from './screens/Fixtures'
import { Inbox } from './screens/Inbox'
import { LockerRoom } from './screens/LockerRoom'
import { SeriesEndScreen } from './screens/SeriesEnd'
import { SideChoiceScreen } from './screens/SideChoice'
import { Opposition } from './screens/Opposition'
import { Scouting } from './screens/Scouting'
import { Squad } from './screens/Squad'
import { StandingsScreen } from './screens/Standings'
import { CalendarScreen } from './screens/Calendar'
import { TeamSelect } from './screens/TeamSelect'
import { useGame } from './store/gameStore'
import { Component, useEffect, type ReactNode } from 'react'
import { audio, planningLayers } from './audio/audio'
import { AudioToggle } from './components/AudioToggle'
import { SHELL_SCREENS } from './store/gameStore'

/** A render error used to unmount the whole tree and leave a black page; this shows the message and a way back instead. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#0b0f1a', color: '#e6ecff', padding: 24, textAlign: 'center' }}>
        <div>
          <p style={{ fontSize: 18, fontWeight: 700 }}>화면을 그리는 중 오류가 발생했습니다</p>
          <p style={{ opacity: 0.6, margin: '8px 0 16px', fontSize: 13 }}>{this.state.error.message}</p>
          <button style={{ padding: '8px 18px', background: '#2d56ff', borderRadius: 6, fontWeight: 700 }} onClick={() => { useGame.setState({ screen: 'dashboard', result: null, live: null }); this.setState({ error: null }) }}>대시보드로 돌아가기</button>
        </div>
      </div>
    )
  }
}

export default function App() {
  const { screen, season, live, result, wrap } = useGame()
  // Browsers only allow audio after a user gesture: unlock on the first interaction.
  useEffect(() => {
    const unlock = () => audio.unlock()
    window.addEventListener('pointerdown', unlock, { once: false })
    window.addEventListener('keydown', unlock)
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [])
  // Draft music plays on the team-select and draft screens only.
  useEffect(() => {
    // the draft screen drives its own layered music; the title screen plays the client's planning-phase track
    if (screen === 'title') audio.setMusic('planning', planningLayers())
    else if (screen !== 'draft') audio.stopMusic()
  }, [screen])
  // the shell has its own audio control in the sidebar
  return <ErrorBoundary><Screens screen={screen} season={season} live={live ?? wrap} result={result} />{!SHELL_SCREENS.includes(screen) && <AudioToggle />}</ErrorBoundary>
}

function Screens({ screen, season, live, result }: { screen: string; season: unknown; live: unknown; result: unknown }) {
  if (screen !== 'title' && !season) return <TeamSelect />
  if (screen === 'draft' && live) return <DraftScreen />
  if (screen === 'seriesEnd' && live) return <SeriesEndScreen />
  if (screen === 'locker' && live) return <LockerRoom />
  if (screen === 'sides' && live) return <SideChoiceScreen />
  if (screen === 'match' && result) return <MatchScreen />
  if (screen === 'post' && result) return <PostMatch />
  switch (screen) {
    case 'dashboard': return <Dashboard />
    case 'inbox': return <Inbox />
    case 'squad': case 'roster': return <Squad />
    case 'academy': return <Academy />
    case 'opposition': return <Opposition />
    case 'fixtures': case 'schedule': return <Fixtures />
    case 'calendar': return <CalendarScreen />
    case 'competition': case 'standings': return <StandingsScreen />
    case 'meta': return <MetaReport />
    case 'scouting': return <Scouting />
    default: return <TeamSelect />
  }
}
