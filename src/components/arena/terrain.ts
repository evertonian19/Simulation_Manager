// Smooth Summoner's-Rift-like ground: the walkable mask becomes a height field (lanes and jungle floor flat, walls a soft ridge), painted with the game's own minimap.
import * as THREE from 'three'
import { BASE } from '../../engine/mapGeo'
import { WALK_N, WALK_ROWS } from '../../engine/walkMask'
import { DDRAGON_VERSION } from '../../data'
import { buildStaticMap } from '../battlemap/staticLayer'

const MAP_URL = `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/map/map11.png`
const DETAIL_URL = 'https://raw.communitydragon.org/latest/game/assets/maps/kitpieces/srx/base/textures/terrain_toplane_ground_a.png'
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

export const hash2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }

/** Ground texture: the real minimap (once it has loaded) over the vector map that is shown meanwhile or if the image cannot be had. */
export function groundTexture(onReady?: () => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048
  const ctx = cv.getContext('2d')!
  ctx.drawImage(buildStaticMap(2048), 0, 0)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  const img = new Image(); img.crossOrigin = 'anonymous'
  img.onload = () => {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, 2048, 2048)
    // the minimap is 512 px: a little deterministic grain keeps the enlargement from looking like smeared paint
    const d = ctx.getImageData(0, 0, 2048, 2048), p = d.data
    for (let i = 0, k = 0; i < p.length; i += 4, k++) {
      const g = (hash2(k % 2048, (k / 2048) | 0) - 0.5) * 14, lum = (p[i] + p[i + 1] + p[i + 2]) / 3, w = Math.max(0, 1 - lum / 40) // near-black rock/void becomes mossy dark green
      p[i] = p[i] * (1 - w) + 44 * w + g; p[i + 1] = p[i + 1] * (1 - w) + 66 * w + g; p[i + 2] = p[i + 2] * (1 - w) + 46 * w + g
    }
    ctx.putImageData(d, 0, 0)
    t.needsUpdate = true; onReady?.()
  }
  img.src = MAP_URL
  return t
}

export function buildTerrain(map: THREE.Texture, W: number) {
  const h = blurred(2), V = N + 1
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2), idx: number[] = []
  for (let y = 0; y < V; y++) for (let x = 0; x < V; x++) {
    const i = y * V + x, wall = h[i], edge = x < 3 || y < 3 || x > N - 3 || y > N - 3 ? 1 : 0
    const up = Math.max(0, wall - 0.25) / 0.75 // flat floor until a wall is near, then a soft ridge
    pos[3 * i] = (x / N) * W; pos[3 * i + 1] = up * up * (2.6 + 1.2 * hash2(x, y)) + edge * 3; pos[3 * i + 2] = (y / N) * W
    uv[2 * i] = x / N; uv[2 * i + 1] = 1 - y / N
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * V + x; idx.push(a, a + V, a + 1, a + 1, a + V, a + V + 1) }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
  // the game's own ground paint (grass, packed earth, flagstones) tiled finely over the minimap colours: the minimap decides where things are, the tile gives the surface its grain
  const detail = new THREE.TextureLoader().setCrossOrigin('anonymous').load(DETAIL_URL, (t) => { t.needsUpdate = true })
  detail.wrapS = detail.wrapT = THREE.MirroredRepeatWrapping; detail.colorSpace = THREE.SRGBColorSpace; detail.anisotropy = 8
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvDet = uv;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDet;\nuniform sampler2D detailMap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 d1 = texture2D(detailMap, vDet * 9.0).rgb, d2 = texture2D(detailMap, vDet * 47.0 + 0.37).rgb;
      float l1 = dot(d1, vec3(0.333)), l2 = dot(d2, vec3(0.333));
      diffuseColor.rgb *= clamp(0.35 + l1 * 1.5, 0.5, 1.5) * clamp(0.6 + l2 * 0.9, 0.7, 1.3);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.7 + d1 * 1.1), 0.35);`)
  }
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true
  return { mesh, geo, mat: mesh.material as THREE.Material, extra: [detail] }
}

/** Low-poly trees on the walls next to the paths and a few boulders; stone discs under the two bases. All deterministic. */
export function buildFoliage(W: number) {
  const group = new THREE.Group(), cell = W / N
  const spots: [number, number][] = []
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    if (!blockedAt(x, y)) continue
    const near = blockedAt(x - 1, y) + blockedAt(x + 1, y) + blockedAt(x, y - 1) + blockedAt(x, y + 1)
    if (near < 4 && hash2(x, y) < 0.4) spots.push([x, y])
    else if (near === 4 && hash2(x + 9, y + 3) < 0.07) spots.push([x, y])
  }
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.8, 5), leafGeo = new THREE.ConeGeometry(0.6, 1.7, 6), rockGeo = new THREE.DodecahedronGeometry(0.7)
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 }), leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), rockMat = new THREE.MeshLambertMaterial({ color: 0x77786f, flatShading: true })
  const trees = spots.filter(([x, y]) => hash2(x * 3, y * 5) > 0.15), rocks = spots.filter(([x, y]) => hash2(x * 3, y * 5) <= 0.15)
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length), leaves = new THREE.InstancedMesh(leafGeo, leafMat, trees.length), stones = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color()
  trees.forEach(([x, y], i) => {
    const s = 0.8 + hash2(x, y * 2) * 0.9, px = (x + 0.5 + (hash2(y, x) - 0.5) * 0.8) * cell, pz = (y + 0.5 + (hash2(x, y + 7) - 0.5) * 0.8) * cell, base = 1.1
    m.compose(new THREE.Vector3(px, base + 0.4 * s, pz), q, new THREE.Vector3(s, s, s)); trunks.setMatrixAt(i, m)
    m.compose(new THREE.Vector3(px, base + 1.8 * s, pz), q, new THREE.Vector3(s, s * (0.9 + hash2(y, x) * 0.5), s)); leaves.setMatrixAt(i, m)
    leaves.setColorAt(i, c.setHSL(0.3 + hash2(x, y) * 0.06, 0.45, 0.2 + hash2(y, x * 3) * 0.1))
  })
  rocks.forEach(([x, y], i) => { const s = 0.7 + hash2(x, y) * 1.3; m.compose(new THREE.Vector3((x + 0.5) * cell, 1.2, (y + 0.5) * cell), q, new THREE.Vector3(s, s * 0.7, s)); stones.setMatrixAt(i, m) })
  group.add(trunks, leaves, stones)
  // stone platforms under the nexus areas
  const platGeo = new THREE.CylinderGeometry(9, 10, 0.5, 28), platMat = new THREE.MeshLambertMaterial({ color: 0x9a9ca3, flatShading: true })
  for (const side of ['blue', 'red'] as const) { const p = new THREE.Mesh(platGeo, platMat); p.position.set(BASE[side][0] * W, 0.2, BASE[side][1] * W); group.add(p) }
  const dispose = () => { for (const g of [trunkGeo, leafGeo, rockGeo, platGeo, trunkMat, leafMat, rockMat, platMat] as { dispose(): void }[]) g.dispose(); trunks.dispose(); leaves.dispose(); stones.dispose() }
  return { group, dispose }
}
