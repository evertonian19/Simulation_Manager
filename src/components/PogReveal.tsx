import { useEffect, useRef, useState } from 'react'
import { CHAMP_BY_ID, TEAM_BY_ID } from '../data'
import type { MatchResult } from '../engine/matchSim'
import { PlayerAvatar, TeamLogo } from './Portraits'
import { k } from './ui'
import '../styles/pog.css'

/** The three best players of the winning side by match score, best last (so the reveal ends on the Player of the Game). */
export function pogCandidates(r: MatchResult) {
  return r.parts.filter((p) => p.side === r.winner).sort((a, b) => b.score - a.score).slice(0, 3).reverse()
}

export const POG_MS = 7000

/** Player-of-the-Game reveal after the nexus falls: three nominees appear, then the winner steps forward with his line. Click / Space / Enter continue. */
export function PogReveal({ r, onDone }: { r: MatchResult; onDone: () => void }) {
  const list = pogCandidates(r), [step, setStep] = useState(0), done = useRef(false)
  const finish = () => { if (done.current) return; done.current = true; onDone() }
  useEffect(() => {
    const ts = [setTimeout(() => setStep(1), 900), setTimeout(() => setStep(2), 2600), setTimeout(finish, POG_MS)]
    const key = (e: KeyboardEvent) => { if (['Escape', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); finish() } }
    window.addEventListener('keydown', key)
    return () => { ts.forEach(clearTimeout); window.removeEventListener('keydown', key) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const win = list[list.length - 1], tid = r.winner === 'blue' ? r.blueTeamId : r.redTeamId
  return (
    <div className={`pog step${step}`} onClick={finish} role="presentation" style={{ ['--tc' as string]: TEAM_BY_ID[tid]?.color ?? '#c8aa6e' }}>
      <div className="pog-head"><TeamLogo id={tid} size={46} /><span>PLAYER OF THE GAME</span></div>
      <div className="pog-row">
        {list.map((p, i) => {
          const isWin = i === list.length - 1
          return (
            <div key={p.idx} className={`pog-card ${isWin ? 'win' : ''}`} style={{ ['--i' as string]: i }}>
              <img className="pog-art" src={CHAMP_BY_ID[p.champId].splash} alt="" />
              <div className="pog-who"><PlayerAvatar playerId={p.playerId} size={isWin ? 84 : 56} /><b>{p.ign}</b><small>{CHAMP_BY_ID[p.champId].name}</small></div>
              <div className="pog-line"><b>{p.kills}/{p.deaths}/{p.assists}</b><span>딜량 {k(p.dmgDealt)}</span><span>킬관여 {Math.round(p.killParticipation * 100)}%</span></div>
            </div>
          )
        })}
      </div>
      {step >= 2 && <p className="pog-name">{win.ign}<small>{CHAMP_BY_ID[win.champId].name} · {win.kills}/{win.deaths}/{win.assists}</small></p>}
    </div>
  )
}
