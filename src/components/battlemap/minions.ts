// Minions for the big match view. Presentation only: the simulation keeps just a pile of blue and red minions per lane (Frame.waves = [front, blue, red]),
// so the individual minions here are derived deterministically from the game clock and those piles. Nothing in here touches the match result.
import { lanePos, LANES, type Lane, type XY } from '../../engine/mapGeo'
import type { MatchResult } from '../../engine/matchSim'
import { FIRST_WAVE, WAVE_EVERY, WAVE_TRAVEL, waveSize } from '../../engine/waves'

export type MinionKind = 'melee' | 'caster' | 'cannon'
export interface Minion { x: number; y: number; side: 'blue' | 'red'; kind: MinionKind; lane: Lane; /** still walking from the base to the fight */ walking: boolean; /** Pile this minion belongs to (lane + side) and its place from the front, for the 3D view's death effects. */ pile?: string; slot?: number }

const SPACING = 0.0085   // distance between two minions along the lane (map 0..1 units are lane progress here, see `at`)
const SIDE_STEP = 0.0065 // two-wide formation: every other minion shifts to the side

/** Wave composition front-to-back: 3 melee, 3 casters, then the cannon (if this wave has one). */
export const composition = (size: number): MinionKind[] => [...Array<MinionKind>(3).fill('melee'), ...Array<MinionKind>(3).fill('caster'), ...(size > 6 ? ['cannon' as const] : [])]

/** Point on a lane at progress p with a sideways shift (perpendicular to the lane direction). */
function at(lane: Lane, p: number, shift: number): XY {
  const a = lanePos(lane, Math.max(0, p - 0.004)), b = lanePos(lane, Math.min(1, p + 0.004)), c = lanePos(lane, p)
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1
  return [c[0] - (dy / len) * shift, c[1] + (dx / len) * shift]
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Index of the wave that spawned last at game time t, or -1 before the first wave. */
export const lastWave = (t: number) => (t < FIRST_WAVE ? -1 : Math.floor((t - FIRST_WAVE) / WAVE_EVERY))

/** How long a wave trades blows after it arrives before the last of it is gone. */
export const FIGHT_LIFE = 26
/** Minions of the waves that have arrived and are still alive at time t (each wave dies off linearly over FIGHT_LIFE). */
export function fightingNow(t: number): number {
  let sum = 0
  for (let w = Math.max(0, lastWave(t) - 2); w <= lastWave(t); w++) {
    const arrive = FIRST_WAVE + w * WAVE_EVERY + WAVE_TRAVEL, age = t - arrive
    if (age < 0) continue
    sum += Math.ceil(waveSize(w, FIRST_WAVE + w * WAVE_EVERY) * (1 - Math.min(1, age / FIGHT_LIFE)))
  }
  return sum
}

/** All minions on the map at game time t (seconds). */
export function minionsAt(r: MatchResult, t: number): Minion[] {
  if (t < FIRST_WAVE) return []
  const fi = Math.min(Math.floor(t / 10), r.frames.length - 1)
  const f0 = r.frames[fi], f1 = r.frames[Math.min(fi + 1, r.frames.length - 1)]
  const k = f1 === f0 ? 0 : Math.max(0, Math.min(1, (t - f0.t) / (f1.t - f0.t)))
  const out: Minion[] = []
  const n = lastWave(t)
  LANES.forEach((lane, li) => {
    const front = lerp(f0.waves[li][0], f1.waves[li][0], k)
    // the piles that are fighting: blue behind the front line, red in front of it; the back of a wave (casters, cannon) survives longest
    for (const side of ['blue', 'red'] as const) {
      const si = side === 'blue' ? 1 : 2
      // what the simulation holds is capped by a screen-only life of each wave: it arrives, trades blows and dies off within ~26 s, a minion at a time
      const count = Math.min(Math.round(lerp(f0.waves[li][si], f1.waves[li][si], k)), fightingNow(t))
      const comp = composition(waveSize(Math.max(0, n), t))
      const alive = comp.slice(Math.max(0, comp.length - count))
      const extra = count - alive.length
      const dir = side === 'blue' ? -1 : 1
      for (let i = 0; i < Math.min(count, 16); i++) {
        const kind = i < extra ? 'melee' : alive[i - extra]
        const p = front + dir * (0.012 + SPACING * Math.floor(i / 2))
        const [x, y] = at(lane, p, (i % 2 === 0 ? 1 : -1) * SIDE_STEP)
        out.push({ x, y, side, kind, lane, walking: false, pile: `${lane}-${side}`, slot: i })
      }
    }
    // waves that spawned in the last WAVE_TRAVEL seconds are still walking to the fight (the simulation adds them to the piles on arrival)
    for (let w = Math.max(0, n - 1); w <= n; w++) {
      const age = t - (FIRST_WAVE + w * WAVE_EVERY)
      if (age < 0 || age >= WAVE_TRAVEL) continue
      const comp = composition(waveSize(w, FIRST_WAVE + w * WAVE_EVERY))
      for (const side of ['blue', 'red'] as const) {
        const startP = side === 'blue' ? 0.015 : 0.985
        const lead = lerp(startP, front, age / WAVE_TRAVEL)
        const dir = side === 'blue' ? -1 : 1
        comp.forEach((kind, i) => {
          const [x, y] = at(lane, lead + dir * (SPACING * Math.floor(i / 2)), (i % 2 === 0 ? 1 : -1) * SIDE_STEP)
          out.push({ x, y, side, kind, lane, walking: true })
        })
      }
    }
  })
  return out
}
