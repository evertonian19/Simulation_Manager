// How much does each group of factors explain who wins? Plays AI-drafted games between real teams and fits a logistic regression of "blue won" on
// (blue minus red) of four feature groups: individual skill, comp, macro (运营) and team synergy. Run: npm run factor-report [-- 600]
import { CHAMP_BY_ID, PATCHES, PLAYER_BY_ID, TEAMS } from '../src/data'
import { laneEdge, synergy } from '../src/ai/draftBrain'
import { analyzeComp, typeMatchup } from '../src/engine/compAnalysis'
import { metaFit, tierPower } from '../src/engine/meta'
import { ROLES } from '../src/types'
import type { Side } from '../src/types'
import { playGame } from '../tests/helpers'

const GROUPS = ['skill', 'comp', 'macro', 'synergy'] as const
type Row = { x: number[]; y: number }
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)

function features(blueId: string, redId: string, seed: number): Row {
  const r = playGame(blueId, redId, seed)
  const side = (s: Side) => r.parts.filter((p) => p.side === s)
  const ids = (s: Side) => side(s).map((p) => p.champId)
  const attrs = (s: Side) => side(s).map((p) => PLAYER_BY_ID[p.playerId].attrs)
  const skill = (s: Side) => mean(attrs(s).map((a) => (a.laning + a.teamfight + a.mechanics) / 3))
  const macro = (s: Side) => mean(attrs(s).map((a) => a.macro * 0.7 + a.mental * 0.3))
  const syn = (s: Side) => { const c = ids(s); let t = 0; for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) t += synergy(c[i], c[j]); return t }
  const comp = (s: Side) => {
    const o: Side = s === 'blue' ? 'red' : 'blue', mine = side(s), foes = side(o)
    const power = mean(mine.map((p) => Math.log(tierPower(PATCHES[0], p.champId)) + 0.05 * metaFit(PATCHES[0], CHAMP_BY_ID[p.champId])))
    const lanes = mean(ROLES.map((role) => laneEdge(mine.find((p) => p.role === role)!.champId, foes.find((p) => p.role === role)!.champId, role)))
    const tm = typeMatchup(analyzeComp(ids(s)).type, analyzeComp(ids(o)).type)
    return power + lanes + tm
  }
  return { x: [skill('blue') - skill('red'), comp('blue') - comp('red'), macro('blue') - macro('red'), syn('blue') - syn('red')], y: r.winner === 'blue' ? 1 : 0 }
}

/** Logistic regression with an intercept (the blue-side edge), fitted by Newton steps. Returns coefficients and the deviance. */
function fit(rows: Row[], use: number[]) {
  const k = use.length + 1
  let b = new Array(k).fill(0)
  const xs = rows.map((r) => [1, ...use.map((i) => r.x[i])])
  for (let it = 0; it < 25; it++) {
    const g = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0))
    xs.forEach((x, n) => {
      const p = 1 / (1 + Math.exp(-x.reduce((a, v, j) => a + v * b[j], 0)))
      for (let i = 0; i < k; i++) { g[i] += (rows[n].y - p) * x[i]; for (let j = 0; j < k; j++) H[i][j] += p * (1 - p) * x[i] * x[j] }
    })
    for (let i = 0; i < k; i++) H[i][i] += 1e-6
    // solve H d = g (Gaussian elimination)
    const A = H.map((row, i) => [...row, g[i]])
    for (let i = 0; i < k; i++) {
      let m = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j
      ;[A[i], A[m]] = [A[m], A[i]]
      for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= k; c++) A[j][c] -= f * A[i][c] }
    }
    const d = new Array(k).fill(0)
    for (let i = k - 1; i >= 0; i--) d[i] = (A[i][k] - A[i].slice(i + 1, k).reduce((a, v, j) => a + v * d[i + 1 + j], 0)) / A[i][i]
    b = b.map((v, i) => v + d[i])
  }
  let dev = 0
  xs.forEach((x, n) => { const p = Math.min(1 - 1e-9, Math.max(1e-9, 1 / (1 + Math.exp(-x.reduce((a, v, j) => a + v * b[j], 0))))); dev -= 2 * (rows[n].y ? Math.log(p) : Math.log(1 - p)) })
  return { b, dev }
}

const n = +(process.argv[2] ?? 600) || 600
const ids = TEAMS.map((t) => t.id)
const rows: Row[] = []
for (let i = 0; i < n; i++) {
  const a = ids[i % ids.length], b = ids[(i * 7 + 3) % ids.length === i % ids.length ? (i + 1) % ids.length : (i * 7 + 3) % ids.length]
  rows.push(features(a, b, 77000 + i * 11))
}
// standardize each feature so the coefficients are comparable
const sd = GROUPS.map((_, g) => Math.sqrt(mean(rows.map((r) => r.x[g] ** 2))) || 1)
rows.forEach((r) => { r.x = r.x.map((v, g) => v / sd[g]) })
const full = fit(rows, [0, 1, 2, 3]), none = fit(rows, [])
console.log(`${n} games, blue win rate ${(mean(rows.map((r) => r.y)) * 100).toFixed(1)}%, deviance explained by the four groups: ${((1 - full.dev / none.dev) * 100).toFixed(1)}%`)
const drops = GROUPS.map((_, g) => fit(rows, [0, 1, 2, 3].filter((i) => i !== g)).dev - full.dev)
const total = drops.reduce((a, b) => a + Math.max(0, b), 0) || 1
GROUPS.forEach((name, g) => console.log(`${name.padEnd(8)} coef ${full.b[g + 1].toFixed(3).padStart(7)} (per sd)   share of explained ${(Math.max(0, drops[g]) / total * 100).toFixed(0).padStart(3)}%`))
// skill and macro come from the same player ratings and are correlated, so also report them together against the draft-side groups (comp + synergy)
const dropBoth = fit(rows, [1, 3]).dev - full.dev, dropDraft = fit(rows, [0, 2]).dev - full.dev
console.log(`player ratings (skill + macro) explain ${(dropBoth / (dropBoth + dropDraft) * 100).toFixed(0)}% | draft side (comp + synergy) ${(dropDraft / (dropBoth + dropDraft) * 100).toFixed(0)}%`)
for (const [g, name] of GROUPS.entries()) {
  const s = [...rows].sort((p, q) => p.x[g] - q.x[g]), qn = Math.floor(s.length / 4)
  console.log(`${name.padEnd(8)} win rate of blue by quartile of its gap: ${[0, 1, 2, 3].map((q) => (mean(s.slice(q * qn, (q + 1) * qn).map((r) => r.y)) * 100).toFixed(0) + '%').join(' / ')}`)
}
