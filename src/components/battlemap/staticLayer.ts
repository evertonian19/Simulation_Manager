// The map's unchanging part, drawn once per size on an offscreen canvas: jungle floor shaped by the walk mask, river, lanes, bases and the two pits.
// Vector drawing from the simulation's own coordinates, so it stays sharp at any size (the Data Dragon map image is only about 512 px).
import { BASE, LANES, OBJ_POS, lanePaths } from '../../engine/mapGeo'
import { WALK_N, WALK_ROWS } from '../../engine/walkMask'

const smooth = (a: number, b: number, x: number) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }

/** Walkable area as a canvas with a soft-edged alpha (the 128x128 mask scaled up and re-thresholded, so the edges are smooth instead of blocky). */
function terrainMask(S: number): HTMLCanvasElement {
  const small = document.createElement('canvas'); small.width = small.height = WALK_N
  const sc = small.getContext('2d')!, id = sc.createImageData(WALK_N, WALK_N)
  WALK_ROWS.forEach((row, y) => { for (let x = 0; x < WALK_N; x++) { const i = (y * WALK_N + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = row.charCodeAt(x) === 49 ? 255 : 0 } })
  sc.putImageData(id, 0, 0)
  const big = document.createElement('canvas'); big.width = big.height = S
  const bc = big.getContext('2d')!
  bc.imageSmoothingEnabled = true; bc.imageSmoothingQuality = 'high'
  bc.drawImage(small, 0, 0, S, S)
  const img = bc.getImageData(0, 0, S, S), d = img.data
  for (let i = 3; i < d.length; i += 4) d[i] = Math.round(smooth(70, 185, d[i]) * 255)
  bc.putImageData(img, 0, 0)
  return big
}

/** Draws the static map at S x S device pixels. */
export function buildStaticMap(S: number): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = cv.height = S
  const ctx = cv.getContext('2d')!
  const px = (p: [number, number]): [number, number] => [p[0] * S, p[1] * S]

  // everything that is land goes on its own canvas and is masked to the walkable area at the end
  const land = document.createElement('canvas'); land.width = land.height = S
  const lc = land.getContext('2d')!
  const g = lc.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.75)
  g.addColorStop(0, '#254a35'); g.addColorStop(1, '#16291f')
  lc.fillStyle = g; lc.fillRect(0, 0, S, S)

  // river: a wide band from the top-left to the bottom-right corner
  lc.lineCap = 'round'; lc.lineJoin = 'round'
  const river = () => { lc.beginPath(); lc.moveTo(S * 0.02, S * 0.02); lc.quadraticCurveTo(S * 0.5, S * 0.5, S * 0.98, S * 0.98) }
  river(); lc.strokeStyle = '#17405f'; lc.lineWidth = S * 0.11; lc.stroke()
  river(); lc.strokeStyle = '#25618c'; lc.lineWidth = S * 0.075; lc.stroke()
  river(); lc.strokeStyle = '#3277a6'; lc.lineWidth = S * 0.03; lc.stroke()

  // lanes: dark edge, tan road, lighter centre line
  for (const [w, c] of [[0.036, '#1c1a14'], [0.028, '#7d6f4c'], [0.006, '#9c8c62']] as const) {
    lc.strokeStyle = c; lc.lineWidth = S * w
    for (const l of LANES) {
      lc.beginPath()
      lanePaths[l].forEach((p, i) => { const [x, y] = px(p); if (i) lc.lineTo(x, y); else lc.moveTo(x, y) })
      lc.stroke()
    }
  }

  // bases: a coloured platform with the fountain ring
  for (const side of ['blue', 'red'] as const) {
    const [x, y] = px(BASE[side]), col = side === 'blue' ? '59,156,255' : '255,77,94'
    lc.fillStyle = `rgba(${col},0.16)`; lc.strokeStyle = `rgba(${col},0.7)`; lc.lineWidth = Math.max(2, S * 0.004)
    lc.beginPath(); lc.arc(x, y, S * 0.095, 0, 7); lc.fill(); lc.stroke()
    lc.beginPath(); lc.arc(x, y, S * 0.05, 0, 7); lc.stroke()
  }

  // the two pits
  for (const [p, col] of [[OBJ_POS.dragon, '#2b5f86'], [OBJ_POS.baron, '#4b3a78']] as const) {
    const [x, y] = px(p)
    lc.fillStyle = '#0d1a2a'; lc.strokeStyle = col; lc.lineWidth = Math.max(2, S * 0.005)
    lc.beginPath(); lc.arc(x, y, S * 0.06, 0, 7); lc.fill(); lc.stroke()
  }

  lc.globalCompositeOperation = 'destination-in'
  lc.drawImage(terrainMask(S), 0, 0)

  // outside the map / walls
  ctx.fillStyle = '#0d1612'; ctx.fillRect(0, 0, S, S)
  ctx.drawImage(land, 0, 0)
  // soft vignette keeps the icons readable
  const v = ctx.createRadialGradient(S / 2, S / 2, S * 0.4, S / 2, S / 2, S * 0.78)
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)')
  ctx.fillStyle = v; ctx.fillRect(0, 0, S, S)
  return cv
}
