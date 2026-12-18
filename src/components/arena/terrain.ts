// Smooth Summoner's-Rift-like ground: the walkable mask becomes a height field (lanes and jungle floor flat, walls a soft ridge), painted with the game's own minimap.
import * as THREE from 'three'
import { WALK_N, WALK_ROWS } from '../../engine/walkMask'
import { DDRAGON_VERSION } from '../../data'
import { CAMPS, OBJ_POS, lanePaths } from '../../engine/mapGeo'
import { buildStaticMap } from '../battlemap/staticLayer'

const MAP_URL = `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/map/map11.png`
const DETAIL_URL = 'https://raw.communitydragon.org/latest/game/assets/maps/kitpieces/srx/base/textures/terrain_toplane_ground_a.png'
const PATCH_URL = 'https://raw.communitydragon.org/latest/game/assets/maps/kitpieces/srx/base/textures/terrain_midlane_ground_a.png' // a real painted top-down ground piece: grass, dirt paths and flagstones
const SPLAT_URL = 'https://raw.communitydragon.org/latest/game/assets/maps/terrainpaint/maps/mapgeometry/sr/base_srx_array_1_of_1.png' // whole-map paint mask: white = paved, magenta = open ground, black = jungle
const PATCH_RECTS = [[140, 1050, 800], [900, 640, 300], [20, 880, 330]] as const // x, y, size in that piece: open ground mix, flagstones, grass
const TINT_URL = 'https://raw.communitydragon.org/latest/game/assets/maps/info/map11/grasstint_srx.png'
const N = WALK_N
const blockedAt = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 1 : WALK_ROWS[y].charCodeAt(x) !== 49 ? 1 : 0)

/** Blocked fraction around a cell, 0..1, blurred over `rad` cells (box blur, two passes). */
function blurred(rad: number): Float32Array {
  let a = new Float32Array((N + 1) * (N + 1))
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) a[y * (N + 1) + x] = (blockedAt(x - 1, y - 1) + blockedAt(x, y - 1) + blockedAt(x - 1, y) + blockedAt(x, y)) / 4
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(a.length)
    for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) {
      let s = 0, n = 0
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx > N || yy > N) continue; s += a[yy * (N + 1) + xx]; n++ }
      b[y * (N + 1) + x] = s / n
    }
    a = b
  }
  return a
}

const PITS: [number, number, number][] = [...CAMPS.map((c) => [c.pos[0], c.pos[1], 0.034] as [number, number, number]), [OBJ_POS.dragon[0], OBJ_POS.dragon[1], 0.06], [OBJ_POS.baron[0], OBJ_POS.baron[1], 0.06]]
export const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }

/** Pre-computed grain (hash2 over 256×256, tiled): a Math.sin per pixel over 4 million pixels was the bulk of the texture build. */
const GRAIN = (() => { const a = new Float32Array(65536); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) a[y << 8 | x] = hash2(x, y); return a })()

/** Ground texture: the real minimap (once it has loaded) over the vector map that is shown meanwhile or if the image cannot be had. */
export function groundTexture(onReady?: () => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048
  const ctx = cv.getContext('2d')!
  ctx.drawImage(buildStaticMap(2048), 0, 0)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  // the game's own top-down ground colour map (real layout and colours, but only 256 px) under the minimap's exact outlines
  const load = (url: string) => new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = url })
  Promise.all([load(MAP_URL), load(TINT_URL)]).then(([img, tint]) => {
    if (!img) return
    const S = 2048, tc = document.createElement('canvas'); tc.width = tc.height = S
    const tx = tc.getContext('2d')!
    if (tint) { tx.imageSmoothingQuality = 'high'; tx.drawImage(tint, 0, 10, 256, 236, 0, 0, S, S) } // the picture has a dark margin top and bottom
    const tp = tint ? tx.getImageData(0, 0, S, S).data : null
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, S, S)
    const d = ctx.getImageData(0, 0, S, S), p = d.data
    for (let i = 0, k = 0; i < p.length; i += 4, k++) {
      const g = (GRAIN[((k >> 11) & 255) << 8 | (k & 255)] - 0.5) * 12, lum = (p[i] + p[i + 1] + p[i + 2]) / 3, wall = Math.max(0, 1 - lum / 40)
      const water = p[i + 2] > p[i] + 40 && p[i + 2] > 100 ? 1 : 0
      let r = p[i], gg = p[i + 1], b = p[i + 2]
      if (tp && !water) { // the real colours replace the schematic's flat paint; walls become dark mossy versions of them
        const k4 = i, f = 1.35 * (1 - 0.55 * wall)
        r = Math.min(255, tp[k4] * f + 6); gg = Math.min(255, tp[k4 + 1] * f + 10); b = Math.min(255, tp[k4 + 2] * f + 4)
      } else if (!tp) { r = r * (1 - wall) + 44 * wall; gg = gg * (1 - wall) + 66 * wall; b = b * (1 - wall) + 46 * wall }
      p[i] = r + g; p[i + 1] = gg + g; p[i + 2] = b + g
    }
    ctx.putImageData(d, 0, 0)
    t.needsUpdate = true; onReady?.()
  })
  return t
}

export function buildTerrain(map: THREE.Texture, W: number) {
  const h = blurred(2), V = N + 1
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2), idx: number[] = []
  for (let y = 0; y < V; y++) for (let x = 0; x < V; x++) {
    const i = y * V + x, wall = h[i], edge = x < 3 || y < 3 || x > N - 3 || y > N - 3 ? 1 : 0
    const up = Math.max(0, wall - 0.25) / 0.75 // flat floor until a wall is near, then a soft ridge
    let rim = 0 // a low earthen lip around every camp and the dragon / baron pits, so they read as pits while the floor (where the units stand) stays flat
    for (const [cx, cy, r0] of PITS) { const d = Math.hypot(x / N - cx, y / N - cy); rim = Math.max(rim, Math.exp(-(((d - r0) / (r0 * 0.28)) ** 2))) }
    pos[3 * i] = (x / N) * W; pos[3 * i + 1] = up * up * (2.6 + 1.2 * hash2(x, y)) + edge * 3 + rim * 0.55; pos[3 * i + 2] = (y / N) * W
    uv[2 * i] = x / N; uv[2 * i + 1] = 1 - y / N
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * V + x; idx.push(a, a + V, a + 1, a + 1, a + V, a + V + 1) }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
  // the game's own ground paint (grass, packed earth, flagstones) tiled finely over the minimap colours: the minimap decides where things are, the tile gives the surface its grain
  const detail = new THREE.TextureLoader().setCrossOrigin('anonymous').load(DETAIL_URL, (t) => { t.needsUpdate = true })
  detail.wrapS = detail.wrapT = THREE.MirroredRepeatWrapping; detail.colorSpace = THREE.SRGBColorSpace; detail.anisotropy = 8
  // the painted ground piece, cropped to its open part and tiled over the minimap colours once it has loaded (patchMix stays 0 until then, or forever if it cannot be had)
  const patchMix = { value: 0 }, splatMix = { value: 0 }
  const patchCv = document.createElement('canvas'); patchCv.width = 1024; patchCv.height = 3072 // three 1024 tiles stacked: mix, stone, grass
  const patch = new THREE.CanvasTexture(patchCv); patch.wrapS = patch.wrapT = THREE.MirroredRepeatWrapping; patch.colorSpace = THREE.SRGBColorSpace; patch.anisotropy = 8
  const splat = new THREE.Texture(); splat.colorSpace = THREE.NoColorSpace; splat.wrapS = splat.wrapT = THREE.ClampToEdgeWrapping; splat.minFilter = THREE.LinearFilter; splat.generateMipmaps = false
  const sim = new Image(); sim.crossOrigin = 'anonymous'; sim.onload = () => { splat.image = sim; splat.needsUpdate = true; splatMix.value = 1 }; sim.src = SPLAT_URL
  const pim = new Image(); pim.crossOrigin = 'anonymous'
  pim.onload = () => { const cx = patchCv.getContext('2d')!; PATCH_RECTS.forEach((r, k) => cx.drawImage(pim, r[0], r[1], r[2], r[2], 0, k * 1024, 1024, 1024)); patch.needsUpdate = true; patchMix.value = 1 }
  pim.src = PATCH_URL
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail }; sh.uniforms.patchMap = { value: patch }; sh.uniforms.patchMix = patchMix; sh.uniforms.splatMap = { value: splat }; sh.uniforms.splatMix = splatMix
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvDet = uv;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;\nuniform sampler2D detailMap;\nuniform sampler2D patchMap;\nuniform float patchMix;\nuniform sampler2D splatMap;\nuniform float splatMix;\nvec3 pT(float k, vec2 u){ return texture2D(patchMap, vec2(u.x, (fract(u.y) + k) / 3.0)).rgb; }')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 d1 = texture2D(detailMap, vDet * 9.0).rgb, d2 = texture2D(detailMap, vDet * 47.0 + 0.37).rgb;
      float l1 = dot(d1, vec3(0.333)), l2 = dot(d2, vec3(0.333));
      diffuseColor.rgb *= clamp(0.35 + l1 * 1.5, 0.5, 1.5) * clamp(0.6 + l2 * 0.9, 0.7, 1.3);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.7 + d1 * 1.1), 0.35);
      // painted ground over open land (not over water or the dark walls), at two scales so the repeat is hard to spot
      vec3 sp = texture2D(splatMap, vec2(1.0 - vDet.x, vDet.y)).rgb;
      float stoneW = splatMix * smoothstep(0.55, 0.85, min(sp.r, sp.g) + 0.0), grassW = splatMix * smoothstep(0.3, 0.7, sp.r) * (1.0 - stoneW) * 0.55;
      vec3 pc = pT(0.0, vDet * 6.0) * 0.65 + pT(0.0, vDet * 2.3 + 0.21) * 0.35;
      pc = mix(pc, pT(1.0, vDet * 9.0), stoneW);
      pc = mix(pc, pT(2.0, vDet * 8.0), grassW);
      float bl = dot(diffuseColor.rgb, vec3(0.333)), isWater = step(diffuseColor.r + 0.12, diffuseColor.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, pc * 3.2, patchMix * 0.92 * smoothstep(0.05, 0.16, bl) * (1.0 - isWater));`)
  }
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true
  return { mesh, geo, mat: mesh.material as THREE.Material, extra: [detail, patch] }
}

/** Low-poly trees on the walls next to the paths and a few boulders; stone discs under the two bases. All deterministic. */
export function buildFoliage(W: number) {
  const group = new THREE.Group(), cell = W / N
  const spots: [number, number][] = []
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    if (!blockedAt(x, y)) continue
    const near = blockedAt(x - 1, y) + blockedAt(x + 1, y) + blockedAt(x, y - 1) + blockedAt(x, y + 1)
    if (near < 4 && hash2(x, y) < 0.2) spots.push([x, y])
    else if (near === 4 && hash2(x + 9, y + 3) < 0.04) spots.push([x, y])
  }
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.8, 5), leafGeo = new THREE.IcosahedronGeometry(0.95, 1), rockGeo = new THREE.DodecahedronGeometry(0.7)
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 }), leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), rockMat = new THREE.MeshLambertMaterial({ color: 0x77786f, flatShading: true })
  const trees = spots.filter(([x, y]) => hash2(x * 3, y * 5) > 0.15), rocks = spots.filter(([x, y]) => hash2(x * 3, y * 5) <= 0.15)
  const topGeo = new THREE.IcosahedronGeometry(0.62, 1), bushGeo = new THREE.IcosahedronGeometry(0.55, 0), bushMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length), leaves = new THREE.InstancedMesh(leafGeo, leafMat, trees.length), tops = new THREE.InstancedMesh(topGeo, leafMat, trees.length), stones = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color()
  trees.forEach(([x, y], i) => {
    const s = 0.8 + hash2(x, y * 2) * 0.9, px = (x + 0.5 + (hash2(y, x) - 0.5) * 0.8) * cell, pz = (y + 0.5 + (hash2(x, y + 7) - 0.5) * 0.8) * cell, base = 1.1
    m.compose(new THREE.Vector3(px, base + 0.4 * s, pz), q, new THREE.Vector3(s, s, s)); trunks.setMatrixAt(i, m)
    m.compose(new THREE.Vector3(px, base + 1.6 * s, pz), q, new THREE.Vector3(s * 1.15, s * (0.75 + hash2(y, x) * 0.3), s * 1.15)); leaves.setMatrixAt(i, m)
    m.compose(new THREE.Vector3(px + (hash2(x, y + 4) - 0.5) * 0.6 * s, base + 2.35 * s, pz + (hash2(y, x + 4) - 0.5) * 0.6 * s), q, new THREE.Vector3(s, s * 0.9, s)); tops.setMatrixAt(i, m)
    const col = c.setHSL(0.3 + hash2(x, y) * 0.06, 0.5, 0.12 + hash2(y, x * 3) * 0.08)
    leaves.setColorAt(i, col); tops.setColorAt(i, col)
  })
  // brush: low leafy clumps at the jungle walls and around every camp, kept off the lanes
  const laneDist = (x: number, y: number) => { let best = 9; for (const pts of Object.values(lanePaths)) for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u)) } return best }
  const bushes: [number, number, number][] = []
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
    if (blockedAt(x, y)) continue
    const near = blockedAt(x - 1, y) + blockedAt(x + 1, y) + blockedAt(x, y - 1) + blockedAt(x, y + 1)
    if (near > 0 && hash2(x + 21, y + 5) < 0.1 && laneDist((x + 0.5) / N, (y + 0.5) / N) > 0.05) bushes.push([(x + 0.5 + (hash2(y, x + 3) - 0.5) * 0.7) * cell, (y + 0.5 + (hash2(x + 3, y) - 0.5) * 0.7) * cell, 0.8 + hash2(x, y) * 0.9])
  }
  for (const camp of CAMPS) for (let k = 0; k < 5; k++) { const a = hash2(camp.pos[0] * 99, k) * 6.28 + k * 1.2, r = (0.03 + hash2(k, camp.pos[1] * 77) * 0.012) * W; bushes.push([camp.pos[0] * W + Math.cos(a) * r, camp.pos[1] * W + Math.sin(a) * r, 0.9 + hash2(k, a) * 0.6]) }
  const brush = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length)
  bushes.forEach(([bx, bz, bs], i) => { m.compose(new THREE.Vector3(bx, 0.55 * bs, bz), q, new THREE.Vector3(bs * 1.5, bs * 0.8, bs * 1.5)); brush.setMatrixAt(i, m); brush.setColorAt(i, c.setHSL(0.27 + hash2(i, 3) * 0.07, 0.55, 0.14 + hash2(3, i) * 0.08)) })
  rocks.forEach(([x, y], i) => { const s = 0.7 + hash2(x, y) * 1.3; m.compose(new THREE.Vector3((x + 0.5) * cell, 1.2, (y + 0.5) * cell), q, new THREE.Vector3(s, s * 0.7, s)); stones.setMatrixAt(i, m) })
  group.add(trunks, leaves, tops, stones, brush)
  // stone platforms under the nexus areas
  const platGeo = new THREE.CylinderGeometry(9, 10, 0.5, 28), platMat = new THREE.MeshLambertMaterial({ color: 0x9a9ca3, flatShading: true })
  // (no platform discs: the ground picture already shows the real base floor)
  const dispose = () => { for (const g of [trunkGeo, leafGeo, topGeo, bushGeo, rockGeo, platGeo, trunkMat, leafMat, bushMat, rockMat, platMat] as { dispose(): void }[]) g.dispose(); trunks.dispose(); leaves.dispose(); tops.dispose(); brush.dispose(); stones.dispose() }
  return { group, dispose }
}
