import { Dashboard } from './screens/Dashboard'
import { Fixtures } from './screens/Fixtures'
import { Inbox } from './screens/Inbox'
import { Squad } from './screens/Squad'
import { TeamSelect } from './screens/TeamSelect'
import { useGame } from './store/gameStore'
import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { StageTransition } from './components/StageTransition'
import { audio, planningLayers } from './audio/audio'
import { AudioToggle } from './components/AudioToggle'
import { SHELL_SCREENS } from './store/gameStore'

// the match-day screens and the rarely opened management screens load on demand, so the first paint doesn't parse them (and the draft data) up front
const DraftScreen = lazy(() => import('./screens/Draft').then((m) => ({ default: m.DraftScreen })))
const MatchScreen = lazy(() => import('./screens/Match').then((m) => ({ default: m.MatchScreen })))
const PostMatch = lazy(() => import('./screens/PostMatch').then((m) => ({ default: m.PostMatch })))
const LockerRoom = lazy(() => import('./screens/LockerRoom').then((m) => ({ default: m.LockerRoom })))
const SeriesEndScreen = lazy(() => import('./screens/SeriesEnd').then((m) => ({ default: m.SeriesEndScreen })))
const SideChoiceScreen = lazy(() => import('./screens/SideChoice').then((m) => ({ default: m.SideChoiceScreen })))
const MetaReport = lazy(() => import('./screens/MetaReport').then((m) => ({ default: m.MetaReport })))
const Scouting = lazy(() => import('./screens/Scouting').then((m) => ({ default: m.Scouting })))
const Opposition = lazy(() => import('./screens/Opposition').then((m) => ({ default: m.Opposition })))
const StandingsScreen = lazy(() => import('./screens/Standings').then((m) => ({ default: m.StandingsScreen })))
const CalendarScreen = lazy(() => import('./screens/Calendar').then((m) => ({ default: m.CalendarScreen })))
const Academy = lazy(() => import('./screens/Academy').then((m) => ({ default: m.Academy })))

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
  // entering the match flow from the dashboard, and starting the game from the line-up, play the stage transition
  const prev = useRef(screen)
  const [trans, setTrans] = useState(0)
  useEffect(() => {
    const was = prev.current; prev.current = screen
    if ((was === 'dashboard' && ['locker', 'sides', 'draft'].includes(screen)) || (was === 'draft' && screen === 'match')) setTrans((k) => k + 1)
  }, [screen])
  const endTrans = useCallback(() => setTrans(0), [])
  // the shell has its own audio control in the sidebar
  return <ErrorBoundary>{trans > 0 && <StageTransition key={trans} blue={live?.blue} red={live?.red} onDone={endTrans} />}<Suspense fallback={<div style={{ minHeight: '100vh', background: '#05070d' }} />}><Screens screen={screen} season={season} live={live ?? wrap} result={result} /></Suspense>{!SHELL_SCREENS.includes(screen) && <AudioToggle />}</ErrorBoundary>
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
