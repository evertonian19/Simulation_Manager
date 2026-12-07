import { TEAM_BY_ID } from '../data'
import type { MatchResult } from '../engine/matchSim'
import { TeamLogo } from './Portraits'
import { MONSTER_ART } from './monsters'
import { fmtDur, k } from './ui'
import '../styles/broadcast.css'

type Side = 'blue' | 'red'
const Tower = () => <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M3 3h3v2h2V3h4v2h2V3h3v5l-2 2v6h2v2H3v-2h2v-6L3 8z" fill="currentColor" /></svg>
const Coin = () => <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><circle cx="10" cy="10" r="9" fill="currentColor" /><path d="M7 5h2.2v7H13v2H7z" fill="#0b0b2a" /></svg>
const Emblem = () => <svg className="sb-emblem" viewBox="0 0 120 70" aria-hidden><polygon points="2,4 118,4 72,66 60,50 48,66" fill="#f4f6ff" opacity=".92" /><polygon points="22,12 98,12 60,40" fill="#1b1550" /></svg>

/** Broadcast-style scoreboard: teams, towers, gold, kills and the clock on top; drakes, grubs, herald and baron underneath. */
export function Scoreboard({ r, f, t, drakes, wins, need }: { r: MatchResult; f: MatchResult['frames'][number]; t: number; drakes: Record<Side, string[]>; wins: [number, number]; need: number }) {
  const lead = f.teamGold[0] - f.teamGold[1]
  const team = (side: Side) => {
    const n = side === 'blue' ? 0 : 1, id = side === 'blue' ? r.blueTeamId : r.redTeamId, tm = TEAM_BY_ID[id]
    const gold = <span className="sb-gold"><Coin /><b>{k(f.teamGold[n])}</b>{(side === 'blue' ? lead > 0 : lead < 0) && <em>+{k(Math.abs(lead))}</em>}</span>
    const tow = <span className="sb-tower"><Tower /><b>{f.towers[n]}</b></span>
    const pips = <span className="sb-pips">{Array.from({ length: need }, (_, i) => <i key={i} className={i < wins[n] ? 'on' : ''} />)}</span>
    const name = <b className="sb-name">{tm.short}</b>
    const logo = <TeamLogo id={id} size={44} />
    return (
      <div className={`sb-team ${side}`} style={{ ['--tc' as string]: tm.color }}>
        {side === 'blue' ? <>{pips}{logo}{name}</> : <>{name}{logo}{pips}</>}
        <div className="sb-stats">{side === 'blue' ? <>{tow}{gold}</> : <>{gold}{tow}</>}</div>
      </div>
    )
  }
  const drakeRow = (side: Side) => (
    <div className={`sb-drakes ${side}`}>
      {Array.from({ length: 4 }, (_, i) => drakes[side][i] ? <img key={i} src={MONSTER_ART[drakes[side][i]]} alt="" /> : <span key={i} className="empty" />)}
    </div>
  )
  const mons = (side: Side) => {
    const n = side === 'blue' ? 0 : 1
    return (
      <div className={`sb-mons ${side}`}>
        <span title="공허 유충"><img src={MONSTER_ART.grub} alt="" />{f.grubs[n]}</span>
        <span title="전령"><img src={MONSTER_ART.herald} alt="" />{f.heralds[n]}</span>
        <span title="바론"><img src={MONSTER_ART.baron} alt="" />{f.barons[n]}</span>
      </div>
    )
  }
  return (
    <div className="sb">
      <div className="sb-top" style={{ ['--blue' as string]: TEAM_BY_ID[r.blueTeamId].color, ['--red' as string]: TEAM_BY_ID[r.redTeamId].color }}>
        {team('blue')}
        <div className="sb-mid"><b className="blue" key={`b${f.teamKills[0]}`}>{f.teamKills[0]}</b><Emblem /><b className="red" key={`r${f.teamKills[1]}`}>{f.teamKills[1]}</b></div>
        {team('red')}
      </div>
      <div className="sb-bottom">
        {drakeRow('blue')}{mons('blue')}
        <div className="sb-time">{fmtDur(t)}</div>
        {mons('red')}{drakeRow('red')}
      </div>
    </div>
  )
}
