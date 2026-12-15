import { useEffect, useRef, useState } from 'react'
import { CHAMP_BY_ID } from '../../data'
import { BASE, CAMPS, CAMP_RESPAWN, LANES, OBJ_POS, towerPos, type XY } from '../../engine/mapGeo'
import type { MatchResult } from '../../engine/matchSim'
import { mmss, objTimers } from '../../engine/objTimers'
import { DDRAGON_VERSION } from '../../data'
import { DRAGON_KEY, MONSTER_ART, STRUCT_ART } from '../monsters'
import { champPositions } from './champs'
import { buildStaticMap } from './staticLayer'
import '../../styles/battlemap.css'

const RIFT_URL = `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/map/map11.png`
const BLUE = '#3b9cff', RED = '#ff4d5e', GOLD = '#c8aa6e'
const MAX_SIZE = 1400

const ready = (im?: HTMLImageElement): im is HTMLImageElement => !!im && im.complete && im.naturalWidth > 0

// images are shared by every map so each one loads once
const art: Record<string, HTMLImageElement> = {}
let loadedCount = 0
let rift: HTMLImageElement | undefined
function loadArt() {
  if (!rift) { rift = new Image(); rift.onload = () => { loadedCount++ }; rift.src = RIFT_URL }
  for (const [k, url] of [...Object.entries(MONSTER_ART), ...Object.entries(STRUCT_ART)]) {
    if (art[k]) continue
    const im = new Image(); im.onload = () => { loadedCount++ }; im.src = url; art[k] = im
  }
}

/** The big match view: a map of the whole rift (the real Summoner's Rift minimap image) with towers, jungle camps, epic monsters and the ten champions as round portrait signs gliding along their routes. `timeRef` holds the game clock (s). */
export function BattleMap({ result, timeRef, mini = false, onPick }: { result: MatchResult; timeRef: { current: number }; /** small corner version */ mini?: boolean; /** click on the map: position 0..1 */ onPick?: (p: XY) => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const champImgs = useRef<Record<string, HTMLImageElement>>({})
  const [size, setSize] = useState(0)

  useEffect(() => { loadArt() }, [])
  useEffect(() => {
    for (const p of result.parts) {
      if (champImgs.current[p.champId]) continue
      const im = new Image(); im.onload = () => { loadedCount++ }; im.src = CHAMP_BY_ID[p.champId].icon; champImgs.current[p.champId] = im
    }
  }, [result])

  // the map fills its container (up to MAX_SIZE) and follows it when the window changes
  useEffect(() => {
    const el = wrap.current!
    const fit = () => setSize(Math.max(mini ? 120 : 320, Math.min(mini ? 260 : MAX_SIZE, Math.round(el.clientWidth))))
    fit()
    const ro = new ResizeObserver(fit); ro.observe(el)
    return () => ro.disconnect()
  }, [mini])

  useEffect(() => {
    if (!size) return
    const canvas = cv.current!
    const dpr = window.devicePixelRatio || 1
    const D = Math.round(size * dpr)
    canvas.width = D; canvas.height = D
    const ctx = canvas.getContext('2d')!
    const S = D // all drawing is in device pixels
    const px = (p: XY): XY => [p[0] * S, p[1] * S]
    const base = buildStaticMap(D)
    const lastT = result.frames[result.frames.length - 1].t
    let raf = 0, drawnT = -1, drawnAssets = -1

    const outlined = (text: string, x: number, y: number, color = '#fff', px2 = S * 0.016, baseline: CanvasTextBaseline = 'top') => {
      ctx.font = `bold ${Math.round(px2)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = baseline
      ctx.lineWidth = Math.max(2, px2 * 0.2); ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(text, x, y)
      ctx.fillStyle = color; ctx.fillText(text, x, y)
    }
    const portrait = (im: HTMLImageElement | undefined, xy: XY, size2: number, o: { ring?: string; dim?: boolean; progress?: number } = {}) => {
      const [x, y] = px(xy), r = size2 / 2
      ctx.save()
      if (o.dim) ctx.globalAlpha = 0.5
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = 'rgba(8,12,20,0.85)'; ctx.fill()
      ctx.save(); ctx.clip()
      if (ready(im)) { ctx.drawImage(im, x - r, y - r, size2, size2); if (o.dim) { ctx.fillStyle = 'rgba(10,14,22,0.45)'; ctx.fillRect(x - r, y - r, size2, size2) } }
      ctx.restore()
      ctx.lineWidth = Math.max(2, size2 * 0.09); ctx.strokeStyle = o.ring ?? 'rgba(200,170,110,0.9)'
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke()
      ctx.restore()
      if (o.progress && o.progress > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(2, size2 * 0.1)
        ctx.beginPath(); ctx.arc(x, y, r + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * o.progress); ctx.stroke()
      }
    }
    const struct = (key: string, xy: XY, size2: number, ring?: string, dim = false) => {
      const [x, y] = px(xy), im = art[key]
      ctx.save()
      if (dim) ctx.globalAlpha = 0.35
      if (ring) { ctx.fillStyle = ring + '55'; ctx.strokeStyle = ring; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, size2 * 0.62, 0, 7); ctx.fill(); ctx.stroke() }
      if (ready(im)) ctx.drawImage(im, x - size2 / 2, y - size2 / 2, size2, size2)
      else { ctx.fillStyle = ring ?? '#d4d4d8'; ctx.fillRect(x - size2 / 4, y - size2 / 4, size2 / 2, size2 / 2) }
      ctx.restore()
    }

    const draw = () => {
      const t = Math.min(timeRef.current, lastT)
      // nothing moves while paused: skip the redraw unless the clock moved or an image has just arrived
      if (t === drawnT && loadedCount === drawnAssets) { raf = requestAnimationFrame(draw); return }
      drawnT = t; drawnAssets = loadedCount
      const fi = Math.min(result.frames.length - 1, Math.floor(t / 10)), f0 = result.frames[fi]
      if (ready(rift)) ctx.drawImage(rift, 0, 0, S, S)
      else ctx.drawImage(base, 0, 0)

      // jungle camps: portraits, greyed with a timer ring while they respawn
      CAMPS.forEach((c, i) => {
        const remaining = f0.campUp[i] - t, up = remaining <= 0
        const big = c.kind === 'blue' || c.kind === 'red'
        const sz = S * (big ? 0.044 : c.kind === 'scuttle' ? 0.038 : 0.033)
        const ring = c.side === 'blue' ? BLUE : c.side === 'red' ? RED : '#7fd8ff'
        portrait(art[c.kind], c.pos, sz, { ring: up ? ring : ring + '88', dim: !up, progress: up ? 0 : Math.min(1, remaining / CAMP_RESPAWN[i]) })
        if (!up && (big || c.kind === 'scuttle') && remaining < 400) outlined(mmss(remaining), px(c.pos)[0], px(c.pos)[1] + sz * 0.62, '#e8e2d0', S * 0.014)
      })

      // nexus, inhibitors, towers
      for (const side of ['blue', 'red'] as const) {
        const color = side === 'blue' ? BLUE : RED
        struct('nexus', BASE[side], S * 0.07, color, f0.towerDown[side].every((d) => d >= 4))
        LANES.forEach((l, li) => {
          for (let tier = 0; tier < 3; tier++) {
            const alive = tier >= f0.towerDown[side][li], at = towerPos(side, l, tier)
            struct('tower', at, S * 0.03, alive ? color : undefined, !alive)
            if (tier === 2) {
              const b = BASE[side]
              struct('inhib', [at[0] + (b[0] - at[0]) * 0.1, at[1] + (b[1] - at[1]) * 0.1], S * 0.028, alive ? color : undefined, !alive)
            }
          }
        })
      }

      // epic monsters: the pits show what is (or will be) there with the time until it is up
      const timers = objTimers(result, t)
      const dr = timers.dragon, top = timers.top
      if (dr) {
        const key = dr.kind === 'elder' ? 'elder' : DRAGON_KEY[dr.drake ?? ''] ?? 'fire', up = dr.left <= 0, sz = S * 0.07
        portrait(art[key], OBJ_POS.dragon, sz, { ring: up ? GOLD : GOLD + '88', dim: !up })
        if (!up) outlined(mmss(dr.left), px(OBJ_POS.dragon)[0], px(OBJ_POS.dragon)[1] + sz * 0.62, '#e8e2d0', S * 0.016)
      }
      if (top) {
        const up = top.left <= 0, sz = S * 0.07
        portrait(art[top.kind === 'grub' ? 'grub' : top.kind], OBJ_POS.baron, sz, { ring: up ? '#a35cff' : '#a35cff88', dim: !up })
        if (!up) outlined(mmss(top.left), px(OBJ_POS.baron)[0], px(OBJ_POS.baron)[1] + sz * 0.62, '#e0d0ff', S * 0.016)
      }

      // wards
      result.wards?.forEach((w) => {
        if (t < w.t0 || t > w.t1) return
        const [x, y] = px(w.at), col = w.side === 'blue' ? BLUE : RED, fade = Math.min(1, (w.t1 - t) / 8)
        ctx.globalAlpha = 0.12 * fade; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, S * 0.055, 0, 7); ctx.fill()
        ctx.globalAlpha = 0.9 * fade; ctx.fillStyle = w.control ? '#ff4fd8' : '#f5e66a'; ctx.strokeStyle = col; ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(x, y, S * 0.0065, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1
      })

      // champions
      const pos = champPositions(result, t)
      result.recalls?.forEach((rc) => {
        if (t < rc.start || t > rc.end) return
        const [x, y] = px(pos[rc.idx]), pr = (t - rc.start) / (rc.end - rc.start)
        ctx.strokeStyle = '#7fd8ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, S * 0.034, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2); ctx.stroke()
      })
      const R = S * 0.034
      result.parts.forEach((p, i) => {
        const dead = t >= f0.deadFrom[i] && t < f0.respawnAt[i]
        const color = p.side === 'blue' ? BLUE : RED
        let at: XY = pos[i]
        if (dead) { // dead champions wait at their fountain, dimmed
          const b = BASE[p.side], n = p.idx % 5
          at = [b[0] + (n - 2) * 0.036 + (p.side === 'blue' ? 0.03 : -0.03), b[1] + (p.side === 'blue' ? -0.075 : 0.075)]
        }
        // a round "sign": the portrait in a team-coloured ring, nothing else
        portrait(champImgs.current[p.champId], at, R * 2, { ring: color, dim: dead })
      })
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [result, size, timeRef])

  const pick = (e: React.MouseEvent) => { if (!onPick) return; const b = e.currentTarget.getBoundingClientRect(); onPick([(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]) }
  return <div ref={wrap} className={`bm-wrap ${mini ? 'mini' : ''}`} onClick={pick}><canvas ref={cv} className="bm-canvas" /></div>
}
