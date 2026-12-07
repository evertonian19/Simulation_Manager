import type { GameEvent, MatchResult } from '../engine/matchSim'
import { TEAM_BY_ID } from '../data'
import { ChampIcon } from './Portraits'
import '../styles/broadcast.css'

const Sword = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M20 3l-9 9-2-2 9-9zM8 11l5 5-2 2-1-1-3 3-2-2 3-3-1-1z" fill="#fff" /><path d="M4 20l3-3" stroke="#fff" strokeWidth="2" /></svg>

/** Kills of the last few seconds, top right of the minimap: assists (small), killer, sword, victim, on a band in the killer's team colour. */
export function KillFeed({ r, t, speed }: { r: MatchResult; t: number; speed: number }) {
  const window = Math.max(30, 80 / speed) // game seconds a kill stays up (about 8 s of real time at 1x, never less than 30 game seconds)
  const firstId = r.events.findIndex((e) => e.type === 'kill')
  const items: { e: GameEvent; i: number }[] = []
  r.events.forEach((e, i) => { if (e.type === 'kill' && e.t <= t && t - e.t < window) items.push({ e, i }) })
  return (
    <div className="kf" aria-live="polite">
      {items.slice(-4).map(({ e, i }) => {
        const killer = r.parts[e.killer!], victim = r.parts[e.victim!]
        const tag = i === firstId ? '퍼스트 블러드' : e.rare === 'shutdown' ? '셧다운' : ''
        return (
          <div key={i} className={`kf-row ${e.side} ${t - e.t > window * 0.8 ? 'old' : ''}`} style={{ ['--kc' as string]: TEAM_BY_ID[killer.side === 'blue' ? r.blueTeamId : r.redTeamId].color }}>
            {tag && <span className="kf-tag">{tag}</span>}
            <span className="kf-assists">{(e.assists ?? []).slice(0, 4).map((a) => <ChampIcon key={a} id={r.parts[a].champId} size={22} />)}</span>
            <span className="kf-ch killer"><ChampIcon id={killer.champId} size={44} /></span>
            <Sword />
            <span className="kf-ch victim"><ChampIcon id={victim.champId} size={44} /></span>
          </div>
        )
      })}
    </div>
  )
}
