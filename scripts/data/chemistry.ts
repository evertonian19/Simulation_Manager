// Player chemistry: how many games each pair of players has played together for the same team (2022-26 major leagues and internationals, from the cached
// draft corpus, so no new downloads). Recent games count more. Output: src/data/chemistry.json  { "<idA>|<idB>": weightedGames } with idA < idB.
// Run: npm run sync-chemistry
import { writeFileSync } from 'node:fs'
import { loadCorpus } from './draft-corpus'
import { PLAYERS } from '../../src/data'

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
const RECENT: Record<number, number> = { 2026: 1, 2025: 1, 2024: 0.8, 2023: 0.6, 2022: 0.5 }

async function main() {
  const byKey = new Map<string, string[]>() // normalized ign -> player ids (several people can share a handle)
  for (const p of PLAYERS) if (!p.placeholder) { const k = `${norm(p.ign)}|${p.role}`; byKey.set(k, [...(byKey.get(k) ?? []), p.id]) }
  const corpus = await loadCorpus()
  const pair = new Map<string, number>()
  let seen = 0, matched = 0
  for (const g of corpus) for (const t of g.teams) {
    const ids: string[] = []
    for (const [role, name] of Object.entries(t.players)) {
      seen++
      const c = byKey.get(`${norm(name)}|${role}`)
      if (c?.length === 1) { matched++; ids.push(c[0]) }
    }
    const w = RECENT[g.year] ?? 0.5
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const k = [ids[i], ids[j]].sort().join('|')
      pair.set(k, (pair.get(k) ?? 0) + w)
    }
  }
  const out = Object.fromEntries([...pair.entries()].filter(([, v]) => v >= 2).map(([k, v]) => [k, Math.round(v * 10) / 10]))
  writeFileSync('src/data/chemistry.json', JSON.stringify(out))
  console.log(`player slots ${seen}, matched to a current player ${matched} (${((matched / seen) * 100).toFixed(0)}%), pairs kept ${Object.keys(out).length}`)
}
main().catch((e) => { console.error(e); process.exit(1) })
