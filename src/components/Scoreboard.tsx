import { TEAM_BY_ID } from '../data'
import type { MatchResult } from '../engine/matchSim'
import { TeamLogo } from './Portraits'
import { RoleIcon } from './RoleIcon'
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
  const dia = (side: Side, size: 'sm' | 'lg', art: string | null, n?: number, extra = '', title?: string) => (
    <span className={`sb-dia ${side} ${size} ${art ? 'on' : ''} ${extra}`} title={title}>
      <span className="sb-dia-in">{art ? <img src={art} alt="" /> : null}{n !== undefined && <b>{n}</b>}</span>
    </span>
  )
  // buff clocks: baron lasts 3 minutes, elder 2.5 minutes after the kill
  const buffLeft = (side: Side, type: 'baron' | 'elder', len: number) => {
    let left = 0
    for (const e of r.events) if (e.type === type && e.side === side && e.t <= t && t < e.t + len) left = e.t + len - t
    return left
  }
  const roles = (side: Side) => {
    const base = side === 'blue' ? 0 : 5
    return (
      <div className={`sb-roles ${side}`}>
        {[0, 1, 2, 3, 4].map((k0) => {
          const i = base + k0, dead = t >= f.deadFrom[i] && t < f.respawnAt[i]
          return (
            <span key={i} className={`sb-role ${dead ? 'dead' : ''}`} title={`${r.parts[i].ign}${dead ? ` · 부활 ${Math.ceil(f.respawnAt[i] - t)}초` : ''}`}>
              <RoleIcon role={r.parts[i].role} />
              {dead && <em>{Math.max(0, Math.ceil(f.respawnAt[i] - t))}</em>}
            </span>
          )
        })}
      </div>
    )
  }
  const objs = (side: Side) => {
    const n = side === 'blue' ? 0 : 1
    const elder = r.events.filter((e) => e.type === 'elder' && e.side === side && e.t <= t).length
    const baronLeft = buffLeft(side, 'baron', 180), elderLeft = buffLeft(side, 'elder', 150)
    const slots = Array.from({ length: 4 }, (_, i) => dia(side, 'sm', drakes[side][i] ? MONSTER_ART[drakes[side][i]] : null))
    return (
      <div className={`sb-objs ${side}`}>
        <span className="sb-grub" title="공허 유충"><img src={MONSTER_ART.grub} alt="" /><b>{f.grubs[n]}</b></span>
        <div className="sb-slots">{slots}{elder > 0 && dia(side, 'sm', MONSTER_ART.elder, undefined, elderLeft > 0 ? 'buff' : '', '장로 드래곤')}</div>
        {dia(side, 'sm', MONSTER_ART.herald, f.heralds[n], f.heralds[n] ? '' : 'dim', '전령')}
        <span className="sb-baron">
          {dia(side, 'lg', MONSTER_ART.baron, f.barons[n], baronLeft > 0 ? 'buff' : f.barons[n] ? '' : 'dim', '바론')}
          {baronLeft > 0 && <small>{fmtDur(baronLeft)}</small>}
        </span>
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
        {roles('blue')}{objs('blue')}
        <div className="sb-time">{fmtDur(t)}</div>
        {objs('red')}{roles('red')}
      </div>
    </div>
  )
}
