import type { Champion, Pos } from '../types'
import buildsJson from '../data/builds.json'
import itemsJson from '../data/items.json'
import { ALT, classOf } from './itemTemplates'

// Item names / costs / components come from Data Dragon (ko_KR); standard builds come from lol.ps (`npm run sync-builds`).
export interface Item { name: string; cost: number; from?: number[]; boots?: boolean }
export const ITEMS = itemsJson.items as unknown as Record<number, Item>
interface Std { lane: Pos; core: number[]; boots: number; slots: Record<string, number[]>; count: number }
export const STANDARD = buildsJson.champions as unknown as Record<string, Std>

/** Finished item (not boots) that counts as a power spike. */
export const CORE_COST = 2150
export const isCore = (id: number) => !ITEMS[id]?.boots && (ITEMS[id]?.cost ?? 0) >= CORE_COST
export const itemName = (id: number) => ITEMS[id]?.name ?? String(id)
export const itemIcon = (id: number, version: string = itemsJson.version) => `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png`

const hash = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0)
const pickVariant = (list: number[][], id: string) => list[hash(id) % list.length]
const known = (ids: number[]) => ids.filter((i, k) => ITEMS[i] && ids.indexOf(i) === k)

/** The completed items of a standard build in finishing order (core, then the slot alternatives lol.ps lists for slots 4-5). */
function standardItems(s: Std): number[] {
  const full = known(s.core)
  for (let k = full.length + 1; k <= 5; k++) {
    const alt = (s.slots[k] ?? []).find((i) => ITEMS[i] && !full.includes(i))
    if (alt === undefined) break
    full.push(alt)
  }
  return full
}
/** Pros buy boots after the first completed item. */
const withBoots = (full: number[], boots: number) => known(boots && ITEMS[boots] ? [full[0], boots, ...full.slice(1)] : full)

/** lol.ps only publishes a champion's main lane; elsewhere (and for champions it lacks) the class templates are the fallback. */
export const hasStandard = (ch: Champion, role: Pos) => {
  const s = STANDARD[ch.id]
  return !!s && s.lane === role && standardItems(s).length >= 3
}

/** Build path (purchase order) for a champion played in a role. */
export function buildFor(ch: Champion, role: Pos): number[] {
  if (hasStandard(ch, role)) { const s = STANDARD[ch.id]; return withBoots(standardItems(s), s.boots) }
  return pickVariant(classOf(ch, role).main, ch.id)
}

/** An unusual but sensible build for the same champion (used by eccentric players): one slot swapped for another item lol.ps lists for that slot. */
export function altBuildFor(ch: Champion, role: Pos, pickIdx: number): number[] {
  if (hasStandard(ch, role)) {
    const s = STANDARD[ch.id], full = standardItems(s), variants: number[][] = []
    full.forEach((cur, i) => {
      for (const alt of s.slots[i + 1] ?? []) if (alt !== cur && ITEMS[alt] && !full.includes(alt)) variants.push(full.map((x, j) => (j === i ? alt : x)))
    })
    if (variants.length) return withBoots(variants[pickIdx % variants.length], s.boots)
  }
  const list = ALT[classOf(ch, role).key]
  return list[pickIdx % list.length]
}

/**
 * Pros adapt the defensive slots to what the enemy deals: against an (almost) all-AD team magic resistance items turn into armor items and the boots
 * become Plated Steelcaps; against an all-AP team the other way round. Items that give both (Jak'Sho, Zhonya, Guardian Angel) and every other item stay.
 * Each entry lists replacements in preference order; the first one the player does not already own is taken.
 */
const MR_TO_ARMOR: Record<number, number[]> = {
  6664: [3075, 3143, 3110], 4401: [3143, 3110, 3075], 2504: [3143, 3110, 3075], 3065: [3075, 3110], 3156: [6333, 3026], 3102: [3157, 3026],
  3814: [3026, 3157], 3111: [3047], 3222: [3109, 3050],
}
const ARMOR_TO_MR: Record<number, number[]> = {
  3075: [6664, 4401, 2504], 3143: [4401, 6664, 2504], 3110: [2504, 6664, 4401], 3047: [3111], 6333: [3156, 3814], 3742: [3065, 3156], 3068: [2504, 6664],
}
/** Share of the enemy's damage that is physical: AD champions count fully, mixed ones half. */
export function physicalShare(enemy: Champion[]): number {
  return enemy.length ? enemy.reduce((a, c) => a + (c.dmg === 'AD' ? 1 : c.dmg === 'MIXED' ? 0.5 : 0), 0) / enemy.length : 0.5
}
/** The build with its defensive items matched to the enemy comp (see above); unchanged against a mixed comp. */
export function adaptBuild(build: number[], enemy: Champion[]): number[] {
  const ad = physicalShare(enemy)
  const table = ad >= 0.7 ? MR_TO_ARMOR : ad <= 0.3 ? ARMOR_TO_MR : null
  if (!table) return build
  const out = [...build]
  out.forEach((id, i) => {
    const repl = table[id]?.find((r) => ITEMS[r] && !out.includes(r))
    if (repl !== undefined) out[i] = repl
  })
  return out
}

export interface Purchase { owned: number[]; partial: number | null; spent: number }

/** What a player holds when he can spend `avail` gold on `build`: finished items in order, plus a component icon if saving up. */
export function purchases(build: number[], avail: number): Purchase {
  const owned: number[] = []
  let spent = 0
  for (const id of build) {
    const c = ITEMS[id].cost
    if (spent + c > avail) break
    owned.push(id); spent += c
  }
  const next = build[owned.length]
  let partial: number | null = null
  if (next !== undefined) {
    const left = avail - spent
    // the most expensive component of the next item that fits the leftover gold (the icon a player would hold while saving up)
    const comps = (ITEMS[next].from ?? []).filter((c) => ITEMS[c] && ITEMS[c].cost <= left).sort((a, b) => ITEMS[b].cost - ITEMS[a].cost)
    if (comps.length) partial = comps[0]
  }
  return { owned, partial, spent }
}

/**
 * What a player buys with the 500 starting gold: a Doran's item (shield for tanks, ring for AP, blade otherwise), the jungle pet that fits the champion,
 * World Atlas for supports, and a health potion. Always within 500 gold.
 */
export function starterFor(ch: Champion, role: Pos): number[] {
  const tank = ch.tags[0] === 'Tank' || (ch.tags.includes('Tank') && ch.tags[0] !== 'Marksman'), ap = ch.dmg === 'AP'
  const main = role === 'SUP' ? 3865 : role === 'JGL' ? (tank ? 1103 : ap ? 1102 : 1101) : tank ? 1054 : ap ? 1056 : 1055
  return [main, 2003]
}
