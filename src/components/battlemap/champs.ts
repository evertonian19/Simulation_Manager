// Smooth champion positions between two simulation frames. The simulation stores a position once per second (Frame.track, 10 per frame);
// these are joined with a Catmull-Rom curve so champions glide around corners instead of moving in straight ticks.
import type { XY } from '../../engine/mapGeo'
import type { MatchResult } from '../../engine/matchSim'
import { choreoOf } from '../arena/choreo'

const JUMP = 0.05 // a gap this long between two samples is a recall, teleport or respawn: appear at the destination instead of sliding there

const cr = (p0: number, p1: number, p2: number, p3: number, u: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u)
const far = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]) > JUMP

/** Position of every player at game time t (seconds): the screen choreography (one sample per second, joined with a Catmull-Rom curve). */
export function champPositions(r: MatchResult, t: number): XY[] {
  const ch = choreoOf(r), tt = Math.max(0, Math.min(ch.length - 1, t)), j = Math.min(ch.length - 2, Math.floor(tt)), u = tt - j
  return r.parts.map((_, i) => {
    const a = ch.pos[i], g = (k: number) => [a[2 * Math.max(0, Math.min(ch.length - 1, k))], a[2 * Math.max(0, Math.min(ch.length - 1, k)) + 1]] as XY
    const p1 = g(j), p2 = g(j + 1)
    if (far(p1, p2)) return (u < 0.5 ? p1 : p2) as XY
    const p0 = !far(g(j - 1), p1) ? g(j - 1) : p1, p3 = !far(p2, g(j + 2)) ? g(j + 2) : p2
    return [cr(p0[0], p1[0], p2[0], p3[0], u), cr(p0[1], p1[1], p2[1], p3[1], u)] as XY
  })
}

/** The simulation's own recorded positions (what the screen showed before the choreography). */
export function simPositions(r: MatchResult, t: number): XY[] {
  const last = r.frames.length - 1
  const fi = Math.min(last, Math.max(0, Math.floor(t / 10)))
  const f0 = r.frames[fi], f1 = r.frames[Math.min(fi + 1, last)]
  const k = f1.t === f0.t ? 0 : Math.max(0, Math.min(1, (t - f0.t) / (f1.t - f0.t)))
  return r.parts.map((_, i) => {
    const tr = f1.track?.[i]
    if (!tr?.length) {
      const a = f0.pos[i], b = f1.pos[i]
      return far(a, b) ? (k < 0.5 ? a : b) : ([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] as XY)
    }
    const pts = [f0.pos[i], ...tr]
    const x = k * (pts.length - 1), j = Math.min(pts.length - 2, Math.floor(x)), u = x - j
    const p1 = pts[j], p2 = pts[j + 1]
    if (far(p1, p2)) return (u < 0.5 ? p1 : p2) as XY
    // neighbours only count when they lie on the same walk; across a jump the curve is flattened to the segment ends
    const p0 = j > 0 && !far(pts[j - 1], p1) ? pts[j - 1] : p1
    const p3 = j + 2 < pts.length && !far(p2, pts[j + 2]) ? pts[j + 2] : p2
    return [cr(p0[0], p1[0], p2[0], p3[0], u), cr(p0[1], p1[1], p2[1], p3[1], u)] as XY
  })
}
