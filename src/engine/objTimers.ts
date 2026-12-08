// What the broadcast bar shows about epic monsters: when the next dragon / grubs / herald / baron is up again, and how long a baron or elder buff still runs.
// Pure functions over a finished MatchResult; the rules mirror matchSim.ts (OBJ_TIME, nextDragon = kill + 300, elder = soul/elder kill + 360, baron = kill + 360).
import type { MatchResult } from './matchSim'

type Side = 'blue' | 'red'
export const OBJ = { grubs: 480, grubsEnd: 885, herald: 900, heraldEnd: 1185, baron: 1200, baronGap: 360, dragon: 300, dragonGap: 300, elderGap: 360, baronBuff: 180, elderBuff: 150 } as const

export type TimerKind = 'dragon' | 'elder' | 'grub' | 'herald' | 'baron'
export interface Timer {
  kind: TimerKind
  /** Korean drake name for kind === 'dragon' (the element that spawns next). */
  drake?: string
  /** Game time (s) the monster is up. */
  at: number
  /** Seconds until then; 0 when it is already up. */
  left: number
}
export interface Buff { side: Side; kind: 'baron' | 'elder'; left: number; len: number; /** Gold lead gained since the buff started (positive = the buff holder gained). */ powerPlay: number }
export interface ObjTimers { dragon: Timer | null; top: Timer | null; buffs: Buff[] }

const isSoulLine = (text: string) => text.includes('영혼')

export function objTimers(r: MatchResult, t: number): ObjTimers {
  const fi = Math.min(Math.max(0, Math.floor(t / 10)), r.frames.length - 1)
  const f = r.frames[fi]
  const done = r.events.filter((e) => e.t <= t)
  const mk = (kind: TimerKind, at: number, drake?: string): Timer => ({ kind, drake, at, left: Math.max(0, Math.ceil(at - t)) })

  // dragon slot: elemental drakes until a side has four (the soul), then the elder every 6 minutes
  const kills = done.filter((e) => e.type === 'dragon' && !isSoulLine(e.text))
  const elders = done.filter((e) => e.type === 'elder')
  const count = (s: Side) => kills.filter((e) => e.side === s).length
  const soulKill = (['blue', 'red'] as Side[]).map((s) => kills.filter((e) => e.side === s)[3]).filter(Boolean).sort((a, b) => a.t - b.t)[0]
  let dragon: Timer | null
  if (soulKill || elders.length) {
    const last = elders.length ? elders[elders.length - 1].t : soulKill.t
    dragon = mk('elder', last + OBJ.elderGap)
  } else {
    const n = count('blue') + count('red')
    const order = r.dragonOrder ?? []
    dragon = mk('dragon', n === 0 ? OBJ.dragon : kills[n - 1].t + OBJ.dragonGap, order[Math.min(n, order.length - 1)])
  }

  // the other epic monster in rotation: grubs (the sim hands out three in total), then the herald, then the baron
  const heraldTaken = f.heralds[0] + f.heralds[1] > 0
  const barons = done.filter((e) => e.type === 'baron')
  let top: Timer | null
  if (t < OBJ.grubsEnd && f.grubs[0] + f.grubs[1] < 3) top = mk('grub', OBJ.grubs)
  else if (!heraldTaken && t < OBJ.heraldEnd) top = mk('herald', OBJ.herald)
  else top = mk('baron', barons.length ? barons[barons.length - 1].t + OBJ.baronGap : OBJ.baron)

  // buffs
  const diff = (side: Side, i: number) => {
    const fr = r.frames[Math.min(i, r.frames.length - 1)]
    return side === 'blue' ? fr.teamGold[0] - fr.teamGold[1] : fr.teamGold[1] - fr.teamGold[0]
  }
  const buffs: Buff[] = []
  for (const kind of ['baron', 'elder'] as const) {
    const len = kind === 'baron' ? OBJ.baronBuff : OBJ.elderBuff
    for (const e of done) {
      if (e.type !== kind || t >= e.t + len) continue
      buffs.push({ side: e.side as Side, kind, left: e.t + len - t, len, powerPlay: diff(e.side as Side, fi) - diff(e.side as Side, Math.floor(e.t / 10)) })
    }
  }
  return { dragon, top, buffs }
}

/** m:ss for a countdown. */
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
