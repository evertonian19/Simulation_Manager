import { useEffect } from 'react'
import { CHAMP_BY_ID, TEAM_BY_ID } from '../data'
import { audio } from '../audio/audio'
import { playCue } from '../audio/matchAudio'
import { PlayerAvatar, TeamLogo } from '../components/Portraits'
import { fmtDur, k } from '../components/ui'
import { useGame } from '../store/gameStore'
import '../styles/seriesend.css'

/** The series is decided: a victory (or defeat) screen with the final score, the deciding game and its best player, before the locker room. */
export function SeriesEndScreen() {
  const { wrap, userTeam, go } = useGame()
  useEffect(() => { audio.unlock(); if (wrap && userTeam) playCue(wrap.mine > wrap.theirs ? 'win' : 'lose') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); go('locker') } }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [go])
  if (!wrap || !userTeam) return null
  const g = wrap.game, won = wrap.mine > wrap.theirs
  const oppId = g.blueTeam === userTeam ? g.redTeam : g.blueTeam
  const mvp = g.parts[g.mvp]
  return (
    <div className={`se ${won ? 'win' : 'loss'}`} style={{ ['--tc' as string]: TEAM_BY_ID[userTeam].color }}>
      {won && <div className="se-confetti" aria-hidden>{Array.from({ length: 36 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>}
      <h1>{won ? 'VICTORY' : 'DEFEAT'}<small>{won ? '시리즈 승리' : '시리즈 패배'}</small></h1>
      <div className="se-score"><TeamLogo id={userTeam} size={120} /><b>{wrap.mine}</b><i>:</i><b>{wrap.theirs}</b><TeamLogo id={oppId} size={120} /></div>
      <p className="se-names">{TEAM_BY_ID[userTeam].name} <span>vs</span> {TEAM_BY_ID[oppId].name} · BO{wrap.bestOf}</p>
      {mvp && (
        <div className="se-mvp">
          <img className="se-bg" src={CHAMP_BY_ID[mvp.champId].splash} alt="" />
          <div><small>FINAL GAME MVP</small><b>{mvp.ign}</b><span>{CHAMP_BY_ID[mvp.champId].name} · {mvp.kills}/{mvp.deaths}/{mvp.assists} · 딜량 {k(mvp.dmgDealt)}</span></div>
          <PlayerAvatar playerId={mvp.playerId} size={76} />
        </div>
      )}
      <p className="se-foot">마지막 세트 {fmtDur(g.duration)} · 킬 {g.kills[0]}:{g.kills[1]} · 패치 {g.patchId}</p>
      <button className="se-next" onClick={() => go('locker')}>라커룸으로 →</button>
    </div>
  )
}
