import { useEffect } from 'react'
import { audio } from '../audio/audio'
import { TeamLogo } from './Portraits'
import '../styles/transition.css'

/** "Match start" transition: two panels shut on the centre line, rings spin while the camera drives straight in, then the panels part to reveal the next screen. */
export function StageTransition({ blue, red, onDone }: { blue?: string; red?: string; onDone: () => void }) {
  useEffect(() => { audio.sfx('toPickTrans'); const id = setTimeout(onDone, 1750); return () => clearTimeout(id) }, [onDone])
  return (
    <div className="st" aria-hidden>
      <div className="st-panel l"><div className="st-world" /></div>
      <div className="st-panel r"><div className="st-world" /></div>
      <div className="st-seam" />
      <div className="st-rings">
        <i className="r1" /><i className="r2" /><i className="r3" />
        {blue && red && <div className="st-vs"><TeamLogo id={blue} size={96} /><b>VS</b><TeamLogo id={red} size={96} /></div>}
      </div>
    </div>
  )
}
