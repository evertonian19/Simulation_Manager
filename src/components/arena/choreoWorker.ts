// Runs the screen choreography off the main thread (see prepareChoreo in choreo.ts).
import { buildChoreoForWorker } from './choreo'
import type { MatchResult } from '../../engine/matchSim'

self.onmessage = (m: MessageEvent<MatchResult>) => {
  const out = buildChoreoForWorker(m.data)
  ;(self as unknown as Worker).postMessage(out, out.pos.map((p) => p.buffer))
}
