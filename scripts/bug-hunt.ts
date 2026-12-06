/** Headless bug hunt: plays lots of games and checks invariants. `npm run bug-hunt -- <autoGames> [seasons]` */
import './ls-stub'
import { CHAMP_BY_ID, CHAMPIONS, PATCHES, PLAYERS, TEAMS } from '../src/data'
import { simulateAutoGame, summarize } from '../src/engine/series'
import { MAX_SPEED } from '../src/engine/movement'
import { snapToWalk } from '../src/engine/mapGeo'
import { pickCard } from '../src/engine/pickStats'
import type { MatchResult } from '../src/engine/matchSim'
import { Rng } from '../src/engine/rng'

const GAMES = Number(process.argv[2] ?? 200)
const bad: Record<string, { n: number; ex: string[] }> = {}
const flag = (k: string, ex: string) => { const b = (bad[k] ??= { n: 0, ex: [] }); b.n++; if (b.ex.length < 3) b.ex.push(ex) }
const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

function checkMatch(r: MatchResult, tag: string) {
  const F = r.frames, last = F[F.length - 1]
  for (const f of F) {
    for (const k of ['gold', 'level', 'kills', 'deaths', 'assists', 'cs', 'dmg'] as const) f[k].forEach((v, i) => { if (!fin(v)) flag('nonfinite ' + k, `${tag} p${i} t${f.t}`) })
    f.level.forEach((v, i) => { if (v < 1 || v > 18) flag('level range', `${tag} p${i}=${v}`) })
    f.items.forEach((it, i) => { if (it.length > 7) flag('items>7', `${tag} p${i}`) })
    f.pos.forEach((p, i) => { if (!fin(p[0]) || !fin(p[1]) || p[0] < -0.01 || p[0] > 1.01 || p[1] < -0.01 || p[1] > 1.01) flag('pos outside map', `${tag} p${i} t${f.t} ${p}`) })
  }
  for (let i = 1; i < F.length; i++) {
    const a = F[i - 1], b = F[i]
    ;(['towers', 'dragons', 'barons', 'grubs', 'heralds', 'teamKills'] as const).forEach((k) => { for (const s of [0, 1]) if (b[k][s] < a[k][s]) flag('counter decreased ' + k, `${tag} t${b.t}`) })
    for (let p = 0; p < 10; p++) { if (b.kills[p] < a.kills[p] || b.deaths[p] < a.deaths[p] || b.cs[p] < a.cs[p]) flag('stat decreased', `${tag} p${p} t${b.t}`) }
  }
  const sum = (k: 'kills' | 'deaths', lo: number, hi: number) => last[k].slice(lo, hi).reduce((x, y) => x + y, 0)
  if (sum('kills', 0, 5) !== last.teamKills[0] || sum('kills', 5, 10) !== last.teamKills[1]) flag('team kills != sum', `${tag} ${last.teamKills} vs ${sum('kills', 0, 5)}/${sum('kills', 5, 10)}`)
  if (sum('kills', 0, 5) !== sum('deaths', 5, 10) || sum('kills', 5, 10) !== sum('deaths', 0, 5)) flag('kills != enemy deaths', `${tag}`)
  r.events.forEach((e, i) => { if (i && e.t < r.events[i - 1].t - 0.01) flag('events unordered', `${tag} #${i}`); if (e.t > r.duration + 1) flag('event after end', `${tag} ${e.type} t${e.t.toFixed(1)} dur${r.duration.toFixed(1)} ${e.text}`) })
  const nex = r.events.find((e) => e.type === 'nexus')
  if (!nex) flag('no nexus event', tag); else if (nex.side !== r.winner) flag('nexus side != winner', tag)
  if (r.duration >= 3299) flag('hard cap 55min game', tag); else if (last.towers[r.winner === 'blue' ? 0 : 1] < 5) flag('winner few towers', `${tag} ${last.towers} ${r.events.filter((e) => (e.type === 'tower' || e.type === 'inhib') && e.side === r.winner).map((e) => e.lane + e.type[0] + Math.round(e.t)).join(' ')} dur${Math.round(r.duration)}`)
  // movement
  F.forEach((f, fi) => {
    if (!f.track || fi === F.length - 1) return
    const n = f.track[0].length, dt = 10 / n
    for (let p = 0; p < 10; p++) {
      for (let s = 1; s < n; s++) {
        const a = f.track[p][s - 1], b = f.track[p][s]
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]), tt = f.t - 10 + s * dt
        const tpOrRecall = r.events.some((e) => e.type === 'tp' && Math.abs(e.t - tt) < 12) || r.recalls.some((c) => c.idx === p && c.end > tt - 3 && c.end < tt + 3)
        const respawn = (f.respawnAt[p] > tt - dt - 1 && f.respawnAt[p] < tt + dt + 1) || (f.deadFrom[p] > tt - dt - 1 && f.deadFrom[p] < tt + dt + 1)
        if (d > MAX_SPEED * dt * 1.8 + 0.01 && !tpOrRecall && !respawn) flag('teleport', `${tag} p${p} t${tt.toFixed(0)} d=${d.toFixed(3)}`)
      }
      const dead = f.t >= f.deadFrom[p] + 2 && f.t < f.respawnAt[p] - 2
      if (dead) { const a = f.track[p][0], b = f.track[p][n - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01 && f.t - 10 > f.deadFrom[p]) flag('moves while dead', `${tag} p${p} t${f.t}`) }
    }
  })
  for (const w of r.wards) if (!(w.t1 > w.t0) || w.t0 < 0 || w.t0 > r.duration + 5) flag('bad ward time', `${tag} ${w.t0}-${w.t1}`)
  for (const c of r.recalls) if (!(c.end > c.start) || c.end - c.start > 60) flag('bad recall', `${tag} ${c.start}-${c.end}`)
  r.parts.forEach((p) => { if (!CHAMP_BY_ID[p.champId]) flag('unknown champ', `${tag} ${p.champId}`); if (!fin(p.score)) flag('score nonfinite', tag) })
  if (new Set(r.parts.map((p) => p.champId)).size !== 10) flag('duplicate champ in game', tag)
  if (new Set(r.parts.map((p) => p.playerId)).size !== 10) flag('duplicate player in game', tag)
}

// ---------- A: a user plays whole seasons through the store ----------
import { useGame, migrateSave } from '../src/store/gameStore'
import { allSeries, isStove } from '../src/engine/calendar'
import { standings } from '../src/engine/league'
import { applyAction, arrangeBest, canSelect, currentStep, finalPlayers, isDone, ownerPlayers, skipAction, swapAction, unavailable } from '../src/engine/draft'
import { fillMissingPicks } from '../src/ai/draftAI'
import { aiTurnSafe, rosterOf, setupFromDraft } from '../src/engine/series'
import { simulateMatch } from '../src/engine/matchSim'
import { readinessMap } from '../src/engine/condition'
import { currentPatch } from '../src/store/gameStore'
import type { Side } from '../src/types'

function playSeason(team: string, seed: number, years: number) {
  const rng = new Rng(seed), st = () => useGame.getState()
  st().newGame(team)
  let games = 0, steps = 0, lastSig = '', same = 0
  for (let yr = 0; yr < years; yr++) {
    while (!isStove(st().season!.cal) && steps++ < 4000) {
      const s = st(), sig = `${s.screen}|${s.season!.day}|${s.live?.games.length}|${s.live?.draft.step}|${s.season!.cal.cursor}`
      same = sig === lastSig ? same + 1 : 0; lastSig = sig
      if (same > 5) { flag('progress stalled', `${team} seed${seed} ${sig}`); return }
      try {
        if (s.screen === 'dashboard') {
          s.startNext()
        } else if (s.screen === 'draft' && s.live) {
          const live = s.live, userSide: Side = live.blue === team ? 'blue' : 'red'
          const patch = s.season!.patches.find((p) => p.id === live.patchId) ?? currentPatch(s.season!)
          const rosters = { blue: rosterOf(live.blue), red: rosterOf(live.red) }
          let d = live.draft
          while (!isDone(d)) {
            const stp = currentStep(d)!
            if (stp.side !== userSide) d = aiTurnSafe(d, live.blue, live.red, patch, rng)
            else if (rng.next() < 0.15) d = skipAction(d) // user timeout
            else { const free = CHAMPIONS.filter((c) => canSelect(d, c.id)); d = applyAction(d, free[Math.floor(rng.next() * free.length)].id) }
            if (d.step > 40) { flag('draft runaway', `${team} seed${seed}`); return }
          }
          if (d.picks.blue.length < 5 || d.picks.red.length < 5) d = fillMissingPicks(d, patch, rng, rosters)
          if (d.picks.blue.length !== 5 || d.picks.red.length !== 5) flag('fill left picks missing', `${team} seed${seed} ${d.picks.blue.length}/${d.picks.red.length}`)
          const all = [...d.picks.blue, ...d.picks.red, ...d.bans.blue, ...d.bans.red].filter(Boolean)
          if (new Set(all).size !== all.length) flag('user draft duplicate', `${team} seed${seed}`)
          if ([...d.picks.blue, ...d.picks.red].some((c) => live.locked.includes(c))) flag('user draft fearless broken', `${team} seed${seed}`)
          for (const sd of ['blue', 'red'] as Side[]) {
            if (sd === userSide) { for (let k = 0; k < 2; k++) d = swapAction(d, sd, Math.floor(rng.next() * 5), Math.floor(rng.next() * 5), rosters[sd]); d = { ...d, assign: { ...d.assign, [sd]: ownerPlayers(d.picks[sd], rosters[sd], d.assign?.[sd]).map((p) => p.id) } } }
            else d = arrangeBest(d, sd, rosters[sd])
          }
          d = { ...d, final: true }
          for (const sd of ['blue', 'red'] as Side[]) { const who = finalPlayers(d, sd, rosters[sd]).map((p) => p.id); if (new Set(who).size !== 5) flag('assign not 5 distinct players', `${team} seed${seed}`) }
          s.setDraft(d)
          const r = simulateMatch(setupFromDraft(live.blue, live.red, d, patch, live.gameSeed, { condition: readinessMap(st().condition, [live.blue, live.red]), focus: live.focus, tactics: st().live?.tactics, concept: st().live?.concept, growth: st().growth }))
          checkMatch(r, `user ${team} seed${seed} g${games}`)
          games++
          st().finishDraft(r); st().go('post'); st().finishGame()
        } else if (s.screen === 'locker') {
          s.leaveLocker()
        } else if (s.screen === 'sides') {
          const lv = s.live!; s.chooseSides({ first: rng.next() < 0.5, blue: rng.next() < 0.5 })
          if (st().screen === 'sides') flag('sides not advancing', `${team} seed${seed} ${lv.sideChoiceBy}`)
        } else { s.go('dashboard') }
      } catch (e) { flag('exception in play', `${team} seed${seed} ${s.screen} ${String((e as Error).stack).split('\n').slice(0, 9).join(' | ')}`); return }
      // state sanity + save round trip
      const cur = st()
      for (const [id, v] of Object.entries(cur.condition)) if (!fin((v as { value?: number }).value ?? 0)) flag('condition nonfinite', id)
      if (steps % 25 === 0) { try { const m = migrateSave(JSON.parse(JSON.stringify({ userTeam: cur.userTeam, season: cur.season, condition: cur.condition, growth: cur.growth, training: cur.training, rookies: cur.rookies, year: cur.year, devLog: cur.devLog, inboxRead: cur.inboxRead })), 3) as { userTeam: string }; if (m.userTeam !== team) flag('save roundtrip lost team', team) } catch (e) { flag('save roundtrip throws', String(e)) } }
    }
    const season = st().season!
    if (!isStove(season.cal)) { flag('season did not finish', `${team} seed${seed} steps${steps}`); return }
    if (!season.champion) flag('no champion', `${team} seed${seed} y${yr}`)
    if (!allSeries(season.cal).every((x) => x.winner)) flag('series without winner', `${team} seed${seed} y${yr}`)
    for (const sr of allSeries(season.cal)) {
      const n = Math.ceil(sr.bestOf / 2), wa = sr.games.filter((g) => g.winner === sr.a).length, wb = sr.games.filter((g) => g.winner === sr.b).length
      if (sr.winner && (Math.max(wa, wb) !== n || Math.min(wa, wb) >= n)) flag('series score invalid', `${team} seed${seed} ${sr.id} ${wa}-${wb} bo${sr.bestOf}`)
    }
    const reg = allSeries(season.cal).filter((x) => x.stage === 'regular'), rows = standings(reg, [...new Set(reg.flatMap((x) => [x.a!, x.b!]))])
    if (rows.reduce((a, r) => a + r.w, 0) !== reg.length || rows.reduce((a, r) => a + r.l, 0) !== reg.length) flag('standings W/L != series', `${team} seed${seed}`)
    for (const sr of reg) for (const g of sr.games) { const ps = [...g.picks.blue, ...g.picks.red]; if (new Set(ps).size !== 10) flag('stored game duplicate champs', `${sr.id}`) }
    if (yr < years - 1) st().nextSeason()
  }
  return games
}
const SEASONS = Number(process.argv[3] ?? 1)
const SEED0 = Number(process.argv[4] ?? 100)
for (const [i, team] of (process.argv[5] ?? 'T1,DRX,BNK,BRO').split(',').entries()) { const g = playSeason(team, SEED0 + i, SEASONS); console.log(`user season ${team}: ${g ?? 'aborted'} games played`) }

const t0 = Date.now()
const rng = new Rng(2026)
const ids = TEAMS.map((t) => t.id)
for (let g = 0; g < GAMES; g++) {
  const a = ids[Math.floor(rng.next() * ids.length)]; let b = a
  while (b === a) b = ids[Math.floor(rng.next() * ids.length)]
  const nl = [0, 10, 20, 30][g % 4], locked = CHAMPIONS.map((c) => c.id).sort(() => rng.next() - 0.5).slice(0, nl)
  const tag = `#${g} ${a}v${b} seed${g + 1} lock${nl}`
  try {
    const { result, draft, summary } = simulateAutoGame(a, b, locked, PATCHES[0], g + 1, undefined, g % 2 ? 'red' : 'blue')
    checkMatch(result, tag)
    if (draft.picks.blue.length !== 5 || draft.picks.red.length !== 5) flag('draft incomplete', tag)
    const all = [...draft.picks.blue, ...draft.picks.red, ...draft.bans.blue, ...draft.bans.red].filter(Boolean)
    if (new Set(all).size !== all.length) flag('draft duplicate', tag)
    if ([...draft.picks.blue, ...draft.picks.red].some((c) => locked.includes(c))) flag('fearless lock broken', tag)
    if (!summary.duration || !fin(summary.duration)) flag('bad duration', tag)
  } catch (e) { flag('exception', `${tag} ${String((e as Error).stack).split('\n').slice(0, 3).join(' | ')}`) }
}
for (const p of PLAYERS) for (const c of CHAMPIONS.slice(0, 40)) {
  const k = pickCard(p, c.id)
  if (!/^\d+\.\d%$/.test(k.fearless) && !/^\d+\.\d%$/.test(String(k.fearless))) flag('pickCard fearless format', `${p.id} ${c.id} ${k.fearless}`)
  if (!/^\d+W - \d+L$/.test(k.record) && k.record !== '기록 없음') flag('pickCard record format', `${p.id} ${c.id} ${k.record}`)
}
void snapToWalk; void summarize
const keys = Object.keys(bad)
console.log(`\n== bug-hunt: ${GAMES} games in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${keys.length} violation kinds ==`)
for (const k of keys) console.log(`${String(bad[k].n).padStart(6)}  ${k}\n        ${bad[k].ex.join('\n        ')}`)
process.exit(keys.length ? 1 : 0)
