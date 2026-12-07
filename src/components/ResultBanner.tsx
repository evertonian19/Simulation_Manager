import { TEAM_BY_ID } from '../data'
import type { MatchResult } from '../engine/matchSim'
import { TeamLogo } from './Portraits'
import '../styles/broadcast.css'

export interface GameOutcome { won: boolean; mine: number; theirs: number; need: number; over: boolean; mineId: string; oppId: string; note: string }

/** What this game meant for the user's club: win/loss, the series score after it and where the series stands. */
export function outcomeOf(r: MatchResult, userTeam: string, prior: string[], bestOf: number): GameOutcome {
  const winId = r.winner === 'blue' ? r.blueTeamId : r.redTeamId
  const oppId = r.blueTeamId === userTeam ? r.redTeamId : r.blueTeamId
  const all = [...prior, winId]
  const mine = all.filter((w) => w === userTeam).length, theirs = all.length - mine
  const need = Math.ceil(bestOf / 2), over = mine >= need || theirs >= need, won = winId === userTeam
  const note = over ? (mine > theirs ? '시리즈 승리 확정' : '시리즈 패배') : bestOf === 1 ? '' : mine === need - 1 && theirs === need - 1 ? '결정전 — 마지막 세트' : mine === need - 1 ? '시리즈 매치 포인트' : theirs === need - 1 ? '벼랑 끝 — 한 세트만 더 내주면 패배' : '다음 세트로'
  return { won, mine, theirs, need, over, mineId: userTeam, oppId, note }
}

/** Big VICTORY / DEFEAT strip with the logos and the series score; used as the overlay at the end of a game and as the header of the result screen. */
export function ResultBanner({ o, overlay = false, onClick }: { o: GameOutcome; overlay?: boolean; onClick?: () => void }) {
  return (
    <div className={`rb ${o.won ? 'win' : 'loss'} ${overlay ? 'overlay' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} style={{ ['--tc' as string]: TEAM_BY_ID[o.mineId].color }}>
      <div className="rb-in">
        <h2>{o.won ? 'VICTORY' : 'DEFEAT'}<small>{o.won ? '승리' : '패배'}</small></h2>
        <div className="rb-score"><TeamLogo id={o.mineId} size={56} /><b>{o.mine}</b><i>:</i><b>{o.theirs}</b><TeamLogo id={o.oppId} size={56} /></div>
        {o.note && <p>{o.note}</p>}
        {overlay && <em>클릭하면 바로 넘어갑니다</em>}
      </div>
    </div>
  )
}
