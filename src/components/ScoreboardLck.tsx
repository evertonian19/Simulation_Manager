import { TEAM_BY_ID } from '../data'
import { objTimers, mmss, type Buff, type Timer } from '../engine/objTimers'
import type { MatchResult } from '../engine/matchSim'
import { TeamLogo } from './Portraits'
import { RoleIcon } from './RoleIcon'
import { DRAGON_KEY, FLAT_ART } from './monsters'
import { Coin, Tower, Wings } from './sbIcons'
import { fmtDur, k as kLower } from './ui'

/** The broadcast writes gold with a capital K: 27.5K. */
const k = (n: number) => kLower(n).replace('k', 'K')
import '../styles/broadcast.css'

type Side = 'blue' | 'red'

const timerArt = (tm: Timer) => FLAT_ART[tm.kind === 'dragon' ? DRAGON_KEY[tm.drake ?? ''] ?? 'fire' : tm.kind]
const timerName: Record<Timer['kind'], string> = { dragon: '드래곤', elder: '장로 드래곤', grub: '공허 유충', herald: '협곡의 전령', baron: '내셔 남작' }

/** Respawn clock of one epic monster: its icon and the time until it is up (the icon alone, lit, once it is up). */
function Respawn({ tm, side }: { tm: Timer | null; side: 'left' | 'right' }) {
  if (!tm) return <span className={`sbl-rs ${side} none`} />
  return (
    <span className={`sbl-rs ${side} ${tm.left > 0 ? '' : 'up'}`} title={`${timerName[tm.kind]}${tm.left > 0 ? ` · ${mmss(tm.left)} 후 등장` : ' · 등장'}`}>
      <img src={timerArt(tm)} alt="" />
      {tm.left > 0 ? <b>{mmss(tm.left)}</b> : <b className="up">UP</b>}
    </span>
  )
}

/** Baron / elder buff: icon, time left, a draining bar and the gold the holder gained since the kill. */
function BuffChip({ b }: { b: Buff }) {
  return (
    <span className={`sbl-buff ${b.side} ${b.kind}`} title={b.kind === 'baron' ? '내셔 남작 버프' : '장로 드래곤 버프'}>
      <img src={FLAT_ART[b.kind]} alt="" />
      <span className="in"><b>{mmss(b.left)}</b><i style={{ ['--p' as string]: `${(b.left / b.len) * 100}%` }} /></span>
      <em className={b.powerPlay >= 0 ? 'plus' : 'minus'}>{b.powerPlay >= 0 ? '+' : '-'}{k(Math.abs(b.powerPlay))}</em>
    </span>
  )
}

/** LCK broadcast bar: side-coloured team panels with towers, gold and kills on top; roles, grubs, epic monsters and the clock below; respawn and buff clocks under both ends. */
export function ScoreboardLck({ r, f, t, drakes, label, game }: { r: MatchResult; f: MatchResult['frames'][number]; t: number; drakes: Record<Side, string[]>; label: string; game: number }) {
  const lead = f.teamGold[0] - f.teamGold[1]
  const timers = objTimers(r, t)

  const panel = (side: Side) => {
    const n = side === 'blue' ? 0 : 1, id = side === 'blue' ? r.blueTeamId : r.redTeamId
    const ahead = side === 'blue' ? lead > 0 : lead < 0
    const tow = <span className="sbl-tower"><Tower /><b>{f.towers[n]}</b></span>
    const gold = <span className="sbl-gold"><Coin /><b>{k(f.teamGold[n])}</b>{ahead && <em>+{k(Math.abs(lead))}</em>}</span>
    const team = <span className="sbl-team"><TeamLogo id={id} size={40} /><b>{TEAM_BY_ID[id].short}</b></span>
    return (
      <div className={`sbl-side ${side}`} style={{ ['--tc' as string]: TEAM_BY_ID[id].color }}>
        {side === 'blue' ? <>{team}<span className="sbl-stats">{tow}{gold}</span></> : <><span className="sbl-stats">{gold}{tow}</span>{team}</>}
      </div>
    )
  }

  const roles = (side: Side) => {
    const base = side === 'blue' ? 0 : 5
    return (
      <span className={`sbl-roles ${side}`}>
        {[0, 1, 2, 3, 4].map((o) => {
          const i = base + o, dead = t >= f.deadFrom[i] && t < f.respawnAt[i]
          return (
            <span key={i} className={`sbl-role ${dead ? 'dead' : ''}`} title={`${r.parts[i].ign}${dead ? ` · 부활 ${Math.ceil(f.respawnAt[i] - t)}초` : ''}`}>
              <RoleIcon role={r.parts[i].role} />
              {dead && <em>{Math.max(0, Math.ceil(f.respawnAt[i] - t))}</em>}
            </span>
          )
        })}
      </span>
    )
  }

  // what a side has taken so far, in the order it happened: drake elements, elder, herald, baron — flat icons, no frames
  const epics = (side: Side) => {
    const n = side === 'blue' ? 0 : 1
    const elders = r.events.filter((e) => e.type === 'elder' && e.side === side && e.t <= t).length
    const items: { key: string; art: string; n?: number; title: string }[] = []
    drakes[side].forEach((d, i) => items.push({ key: `d${i}`, art: FLAT_ART[d] ?? '', title: '드래곤' }))
    if (elders) items.push({ key: 'el', art: FLAT_ART.elder, n: elders > 1 ? elders : undefined, title: '장로 드래곤' })
    if (f.heralds[n]) items.push({ key: 'h', art: FLAT_ART.herald, n: f.heralds[n] > 1 ? f.heralds[n] : undefined, title: '협곡의 전령' })
    if (f.barons[n]) items.push({ key: 'b', art: FLAT_ART.baron, n: f.barons[n] > 1 ? f.barons[n] : undefined, title: '내셔 남작' })
    return <span className={`sbl-epics ${side}`}>{items.map((it) => <span key={it.key} className="sbl-epic" title={it.title}><img src={it.art} alt="" />{it.n && <b>{it.n}</b>}</span>)}</span>
  }
  const grubs = (side: Side) => <span className={`sbl-grubs ${side}`} title="공허 유충"><img src={FLAT_ART.grub} alt="" /><b>{f.grubs[side === 'blue' ? 0 : 1]}</b></span>

  const buffOf = (side: Side) => timers.buffs.filter((b) => b.side === side).map((b) => <BuffChip key={b.kind} b={b} />)

  return (
    <div className="sb sb-lck">
      <div className="sbl-top" style={{ ['--blue' as string]: TEAM_BY_ID[r.blueTeamId].color, ['--red' as string]: TEAM_BY_ID[r.redTeamId].color }}>
        {panel('blue')}
        <div className="sbl-mid">
          <b className="blue" key={`b${f.teamKills[0]}`}>{f.teamKills[0]}</b><Wings /><b className="red" key={`r${f.teamKills[1]}`}>{f.teamKills[1]}</b>
        </div>
        {panel('red')}
      </div>
      <div className="sbl-bottom">
        {roles('blue')}{grubs('blue')}
        <span className="sbl-epic-wrap blue">{epics('blue')}</span>
        <span className="sbl-time">{fmtDur(t)}</span>
        <span className="sbl-epic-wrap red">{epics('red')}</span>
        {grubs('red')}{roles('red')}
      </div>
      <div className="sbl-clocks">
        <span className="sbl-clock-grp left"><Respawn tm={timers.dragon} side="left" />{buffOf('blue')}</span>
        <span className="sbl-chip">{label} · GAME {game}</span>
        <span className="sbl-clock-grp right">{buffOf('red')}<Respawn tm={timers.top} side="right" /></span>
      </div>
    </div>
  )
}
