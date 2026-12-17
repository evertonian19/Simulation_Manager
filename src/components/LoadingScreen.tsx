import { useEffect, useRef, useState } from 'react'
import { CHAMP_BY_ID, TEAM_BY_ID } from '../data'
import type { MatchResult } from '../engine/matchSim'
import { SPELLS, spellIcon, type SpellId } from '../engine/spells'
import { TeamLogo } from './Portraits'
import { RoleIcon } from './RoleIcon'
import '../styles/loading.css'

export const LOADING_MS = 4200

/** Pre-game loading screen: five champion cards per side with player names, positions and summoner spells over a progress bar. Click / Space / Enter skip it. */
export function LoadingScreen({ r, game, onDone }: { r: MatchResult; game: number; onDone: () => void }) {
  const done = useRef(false), [pct, setPct] = useState(0)
  const finish = () => { if (done.current) return; done.current = true; onDone() }
  useEffect(() => {
    const t0 = performance.now(); let raf = 0
    const tick = (now: number) => { const p = Math.min(1, (now - t0) / LOADING_MS); setPct(p); if (p < 1) raf = requestAnimationFrame(tick); else finish() }
    raf = requestAnimationFrame(tick)
    const key = (e: KeyboardEvent) => { if (['Escape', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); finish() } }
    window.addEventListener('keydown', key)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const side = (s: 'blue' | 'red') => (
    <div className={`ld-side ${s}`}>
      {r.parts.filter((p) => p.side === s).map((p, i) => {
        const c = CHAMP_BY_ID[p.champId]
        return (
          <div key={p.idx} className="ld-card" style={{ ['--i' as string]: i, ['--p' as string]: Math.min(1, pct * 1.25 - i * 0.04) }}>
            <img className="ld-art" src={c.splash} alt="" />
            <span className="ld-role"><RoleIcon role={p.role} /></span>
            <span className="ld-spells">{(p.spells as SpellId[] | undefined)?.filter((sp) => SPELLS[sp]).map((sp) => <img key={sp} src={spellIcon(sp)} alt="" />)}</span>
            <div className="ld-name"><b>{p.ign}</b><small>{c.name}</small></div>
            <i className="ld-bar"><u /></i>
          </div>
        )
      })}
    </div>
  )
  return (
    <div className="ld" onClick={finish} role="presentation">
      {side('blue')}
      <div className="ld-mid">
        <TeamLogo id={r.blueTeamId} size={72} /><span className="ld-vs">VS<small>{game}세트</small></span><TeamLogo id={r.redTeamId} size={72} />
        <div className="ld-teams"><b>{TEAM_BY_ID[r.blueTeamId]?.short}</b><b>{TEAM_BY_ID[r.redTeamId]?.short}</b></div>
        <div className="ld-progress"><i style={{ width: `${pct * 100}%` }} /></div>
        <small className="ld-hint">클릭 또는 Space 로 건너뛰기</small>
      </div>
      {side('red')}
    </div>
  )
}
