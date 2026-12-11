// Static and slowly changing parts of the 3D rift: ground, jungle walls, towers, inhibitors, nexus, camps and the two pits.
// Map coordinates (0..1, y down, blue base bottom-left) become world X = x * W, Z = y * W, so the default camera looks north from the blue side.
import * as THREE from 'three'
import { BASE, CAMPS, LANES, OBJ_POS, towerPos, type XY } from '../../engine/mapGeo'
import type { Frame, MatchResult } from '../../engine/matchSim'
import { mmss, objTimers } from '../../engine/objTimers'
import { DRAGON_KEY, MONSTER_ART } from '../monsters'
import { MODELS, withModel } from './models'
import { buildFoliage, buildTerrain, groundTexture } from './terrain'
import { shadowGeometry, standeeGeometry, standeeMaterials, standeeTexture, yawToCamera } from './standee'

export const W = 100
export const world = (p: XY, y = 0): THREE.Vector3 => new THREE.Vector3(p[0] * W, y, p[1] * W)
const BLUE = 0x3b9cff, RED = 0xff4d5e

const loader = new THREE.TextureLoader()
loader.setCrossOrigin('anonymous')
const texCache: Record<string, THREE.Texture> = {}
export const tex = (url: string) => (texCache[url] ??= (() => { const t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; return t })())

/** Text drawn on a canvas and shown as a camera-facing sprite; call `set` to change it. */
export function labelSprite(scale = 3) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64
  const ctx = cv.getContext('2d')!, texture = new THREE.CanvasTexture(cv); texture.colorSpace = THREE.SRGBColorSpace
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }))
  sp.scale.set(scale, scale / 4, 1); sp.renderOrder = 10
  let last = ''
  const set = (text: string, color = '#fff') => {
    if (text === last + color) return
    last = text + color
    ctx.clearRect(0, 0, 256, 64); ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(text, 128, 34); ctx.fillStyle = color; ctx.fillText(text, 128, 34)
    texture.needsUpdate = true; sp.visible = text !== ''
  }
  return { sprite: sp, set }
}

let circle: THREE.CanvasTexture | undefined
/** White disc on black: used as the alpha map that makes square sprites round. */
const circleMap = () => {
  if (circle) return circle
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const c = cv.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill()
  return (circle = new THREE.CanvasTexture(cv))
}

/** Round portrait disc facing the camera (monster art, champion icon). */
export function discSprite(url: string, size: number, ring: number) {
  const g = new THREE.Group()
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(url), alphaMap: circleMap(), transparent: true, depthTest: false })); sp.scale.set(size, size, 1); sp.renderOrder = 6
  const rg = new THREE.Sprite(new THREE.SpriteMaterial({ color: ring, alphaMap: circleMap(), transparent: true, depthTest: false })); rg.scale.set(size * 1.16, size * 1.16, 1); rg.renderOrder = 5
  g.add(rg, sp)
  return { group: g, sprite: sp, ring: rg }
}

export interface Rift { group: THREE.Group; update(f: Frame, t: number, cam: THREE.Vector3): void; dispose(): void }

export function buildRift(r: MatchResult): Rift {
  const group = new THREE.Group()
  const disposables: { dispose(): void }[] = []
  const own = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x)

  // ground: smooth height field painted with the real minimap, trees on the walls, stone under the bases
  const map = own(groundTexture())
  const terrain = buildTerrain(map, W); own(terrain.geo); own(terrain.mat); group.add(terrain.mesh)
  const foliage = buildFoliage(W); own(foliage); group.add(foliage.group)
  // a slab under and around the map so the camera never sees the void
  const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(W * 4, W * 4)), own(new THREE.MeshLambertMaterial({ color: 0x1b2a1d })))
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, -0.05, W / 2); group.add(floor)

  group.add(new THREE.HemisphereLight(0xdcecff, 0x6a7a52, 2.9))
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2); sun.position.set(-40, 80, 60)
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 220 })
  sun.target.position.set(W / 2, 0, W / 2); group.add(sun, sun.target)

  // structures
  type Struct = { mesh: THREE.Object3D; ruin: THREE.Object3D; side: 'blue' | 'red'; lane: number; tier: number | 'nexus' }
  const structs: Struct[] = []
  const stone = own(new THREE.MeshLambertMaterial({ color: 0x8a8e96, flatShading: true }))
  const rubble = own(new THREE.MeshLambertMaterial({ color: 0x3b3b40, flatShading: true }))
  const towerGeo = own(new THREE.CylinderGeometry(0.9, 1.3, 5, 8)), topGeo = own(new THREE.OctahedronGeometry(0.9)), inhGeo = own(new THREE.OctahedronGeometry(1.5)), nexGeo = own(new THREE.IcosahedronGeometry(3))
  const rubbleGeo = own(new THREE.DodecahedronGeometry(1.3))
  const glow = (c: number) => own(new THREE.MeshBasicMaterial({ color: c }))
  const spinners: THREE.Object3D[] = []
  // the game's own models replace the placeholder shapes as soon as they have loaded
  const dressMats = new Map<THREE.Texture, THREE.Material>()
  const dress = (holder: THREE.Object3D, hide: THREE.Object3D[], key: string, at: THREE.Vector3) => withModel(key, (m) => {
    let mt = dressMats.get(m.map); if (!mt) { mt = own(new THREE.MeshLambertMaterial({ map: m.map, emissive: 0x222a33 })); dressMats.set(m.map, mt) }
    const mesh = new THREE.Mesh(m.geometry, mt)
    mesh.rotation.y = Math.atan2(W / 2 - at.x, W / 2 - at.z) // turned towards the middle of the map
    mesh.castShadow = true; holder.add(mesh); hide.forEach((h) => { h.visible = false })
  })
  const ruinGroup = (at: THREE.Vector3, scale: number) => { const g = new THREE.Group(), m = new THREE.Mesh(rubbleGeo, rubble); m.scale.setScalar(scale); m.position.y = 0.5; g.add(m); g.position.copy(at); return { g, m } }
  for (const side of ['blue', 'red'] as const) {
    const c = side === 'blue' ? BLUE : RED
    const nexus = new THREE.Group()
    const base = new THREE.Mesh(own(new THREE.CylinderGeometry(4.2, 4.8, 1, 10)), stone); base.position.y = 0.5
    const crystal = new THREE.Mesh(nexGeo, glow(c)); crystal.position.y = 5; spinners.push(crystal)
    nexus.add(base, crystal); nexus.position.copy(world(BASE[side]))
    const nr = ruinGroup(nexus.position, 2.5)
    group.add(nexus, nr.g); structs.push({ mesh: nexus, ruin: nr.g, side, lane: 0, tier: 'nexus' })
    dress(nexus, [base, crystal], side === 'blue' ? 'nexusBlue' : 'nexusRed', nexus.position); dress(nr.g, [nr.m], side === 'blue' ? 'nexusBlueDown' : 'nexusRedDown', nexus.position)
    LANES.forEach((l, li) => {
      for (let tier = 0; tier < 3; tier++) {
        const p = towerPos(side, l, tier)
        const tw = new THREE.Group()
        const body = new THREE.Mesh(towerGeo, stone); body.position.y = 2.5
        const top = new THREE.Mesh(topGeo, glow(c)); top.position.y = 5.9; spinners.push(top)
        tw.add(body, top); tw.position.copy(world(p))
        const ru = ruinGroup(tw.position, 1)
        group.add(tw, ru.g); structs.push({ mesh: tw, ruin: ru.g, side, lane: li, tier })
        dress(tw, [body, top], side === 'blue' ? 'turretBlue' : 'turretRed', tw.position); dress(ru.g, [ru.m], 'turretRubble', tw.position)
        if (tier === 2) {
          const b = BASE[side], ip: XY = [p[0] + (b[0] - p[0]) * 0.1, p[1] + (b[1] - p[1]) * 0.1]
          const inhG = new THREE.Group(); inhG.position.copy(world(ip, 0)); const inh = new THREE.Mesh(inhGeo, glow(c)); inh.position.y = 1.8; spinners.push(inh); inhG.add(inh)
          const ir = ruinGroup(world(ip, 0), 0.7)
          group.add(inhG, ir.g); structs.push({ mesh: inhG, ruin: ir.g, side, lane: li, tier: 3 })
          dress(inhG, [inh], side === 'blue' ? 'inhibBlue' : 'inhibRed', inhG.position); dress(ir.g, [ir.m], side === 'blue' ? 'inhibBlueDown' : 'inhibRedDown', inhG.position)
        }
      }
    })
  }

  // camps and pits: the monster's real portrait on an image standee (thick disc turned to the camera) with a ground shadow and a timer
  const LEAN = -0.8
  const mkStanding = (url: string, rim: number, parent: THREE.Group) => {
    const mats = standeeMaterials(url, rim)
    const mesh = new THREE.Mesh(standeeGeometry(), mats)
    const shadow = new THREE.Mesh(shadowGeometry(), own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false })))
    shadow.position.y = 0.08; shadow.renderOrder = 1
    parent.add(shadow, mesh)
    return { mesh, shadow, mats }
  }
  const pose = (o: { mesh: THREE.Mesh; shadow: THREE.Mesh }, rad: number, k: number, bob: number, wx: number, wz: number, cam: THREE.Vector3) => {
    const yaw = yawToCamera(wx, wz, cam.x, cam.z)
    o.mesh.visible = k > 0.01; o.shadow.visible = k > 0.01
    o.mesh.rotation.set(LEAN, yaw, 0, 'YXZ'); o.mesh.scale.setScalar(Math.max(0.001, rad * k)); o.mesh.position.y = rad * k * 0.72 + 0.1 + bob
    o.shadow.scale.setScalar(Math.max(0.001, rad * k * 0.9))
  }
  // the real game model of a monster once it has loaded (the standee above is what shows until then, or if the file cannot be had)
  const MINIS: Record<string, [number, number, number][]> = { wolves: [[-1.9, 1.2, 0.6], [1.9, 1.0, 0.6]], raptors: [[-2, 1, 0.5], [2, 1.2, 0.5], [-1.2, -1.8, 0.45], [1.4, -1.7, 0.45]], krugs: [[2.2, 0.8, 0.55]] }
  interface Mon { st: ReturnType<typeof mkStanding>; bodies: Map<string, { g: THREE.Group; mat: THREE.MeshLambertMaterial }>; cur: string; parent: THREE.Group }
  const monKey = (m: Mon, key: string) => {
    m.cur = key
    if (m.bodies.has(key) || !MODELS[key]) return
    withModel(key, (mod) => {
      if (m.bodies.has(key)) return
      const mat = own(new THREE.MeshLambertMaterial({ map: mod.map, emissive: 0x1c1c1c })), g = new THREE.Group()
      g.add(new THREE.Mesh(mod.geometry, mat))
      for (const [x, z, sc] of MINIS[key] ?? []) { const mi = new THREE.Mesh(mod.geometry, mat); mi.position.set(x, 0, z); mi.scale.setScalar(sc); mi.rotation.y = x * 0.7; g.add(mi) }
      g.visible = false; m.parent.add(g); m.bodies.set(key, { g, mat })
    })
  }
  const mkMon = (key: string, rim: number, parent: THREE.Group): Mon => { const m: Mon = { st: mkStanding(MONSTER_ART[key], rim, parent), bodies: new Map(), cur: key, parent }; monKey(m, key); return m }
  /** Shows the model (or the standee while there is none). `k` is size, `bob` lifts it, `walk` sways it a little. */
  const monPose = (m: Mon, rad: number, k: number, bob: number, up: boolean, t: number, seed: number, wx: number, wz: number, cam: THREE.Vector3) => {
    m.bodies.forEach((b) => { b.g.visible = false })
    const body = m.bodies.get(m.cur)
    if (!body) { (m.st.mats[1] as THREE.MeshLambertMaterial).color.setScalar(up ? 1 : 0.3); pose(m.st, rad, k, bob, wx, wz, cam); return }
    m.st.mesh.visible = false
    const size = MODELS[m.cur].size
    body.g.visible = k > 0.01; body.mat.color.setScalar(up ? 1 : 0.3)
    body.g.scale.setScalar(Math.max(0.001, k)); body.g.position.y = bob
    body.g.rotation.set(Math.sin(t * 1.7 + seed) * 0.03, yawToCamera(wx, wz, cam.x, cam.z) + (MODELS[m.cur].yaw ?? 0) + Math.sin(t * 0.8 + seed) * 0.12, Math.sin(t * 1.3 + seed * 2) * 0.03, 'YXZ')
    m.st.shadow.visible = k > 0.01; m.st.shadow.scale.setScalar(Math.max(0.001, size * 0.42 * k))
  }
  const camps = CAMPS.map((c, i) => {
    const big = c.kind === 'blue' || c.kind === 'red', ring = c.side === 'blue' ? BLUE : c.side === 'red' ? RED : 0x7fd8ff
    const g = new THREE.Group(); g.position.copy(world(c.pos))
    const st = mkMon(c.kind, ring, g)
    const rad = big ? 2.6 : c.kind === 'scuttle' ? 1.9 : 2.0
    const lb = labelSprite(3.4); lb.sprite.position.y = rad * 2 + 1.2
    g.add(lb.sprite); group.add(g)
    return { g, st, lb, i, rad, wasUp: true, pop: 0 }
  })
  const pit = (p: XY, ring: number) => {
    const g = new THREE.Group(); g.position.copy(world(p))
    const st = mkMon('grub', ring, g)
    const lb = labelSprite(4.5); lb.sprite.position.y = 12
    g.add(lb.sprite); group.add(g)
    return { g, st, lb, url: '', wasUp: false, since: 0 }
  }
  const dragonPit = pit(OBJ_POS.dragon, 0xc8aa6e), baronPit = pit(OBJ_POS.baron, 0xa35cff)
  const PIT_RAD: Record<string, number> = { baron: 5.6, herald: 3.6, grub: 2.2, elder: 5.0, fire: 4.6, earth: 4.6, water: 4.6, air: 4.6, hextech: 4.6, chemtech: 4.6 }
  const setPit = (o: ReturnType<typeof pit>, key: string, up: boolean, t: number, cam: THREE.Vector3, seed: number) => {
    if (o.url !== key) { o.url = key; (o.st.st.mats[1] as THREE.MeshLambertMaterial).map = standeeTexture(MONSTER_ART[key]); o.st.st.mats[1].needsUpdate = true; monKey(o.st, key) }
    // before it spawns there is nothing to see (only the timer); when it spawns it rises out of the ground, then breathes and now and then roars
    if (up && !o.wasUp) o.since = t
    o.wasUp = up
    const rise = up ? Math.min(1, Math.max(0, (t - o.since) / 4)) : 0, ease = 1 - Math.pow(1 - rise, 3)
    const roar = up && rise >= 1 ? Math.max(0, Math.sin(t * 0.9 + seed)) ** 6 * 0.18 : 0
    const k = up ? ease * (1 + 0.03 * Math.sin(t * 2 + seed) + roar) : 0, bob = up ? (1 - ease) * -(PIT_RAD[key] ?? 4) * 1.4 + 0.1 : 0
    monPose(o.st, PIT_RAD[key] ?? 4, k, bob, up, t, seed, o.g.position.x, o.g.position.z, cam)
    if (o.st.bodies.has(key)) o.st.st.mesh.visible = false
  }

  let spin = 0
  return {
    group,
    update(f, t, cam) {
      spin += 0.03
      spinners.forEach((s, i) => { s.rotation.y = spin + i })
      for (const s of structs) {
        const down = s.tier === 'nexus' ? f.towerDown[s.side].every((d) => d >= 4) : s.tier === 3 ? f.towerDown[s.side][s.lane] >= 3 : f.towerDown[s.side][s.lane] > s.tier
        s.mesh.visible = !down; s.ruin.visible = down
      }
      for (const c of camps) {
        const rem = f.campUp[c.i] - t, up = rem <= 0, kind = CAMPS[c.i].kind, big = kind === 'blue' || kind === 'red'
        if (up && !c.wasUp) c.pop = 0.7 // it has just respawned: pop up
        c.wasUp = up
        if (c.pop > 0) c.pop = Math.max(0, c.pop - 0.016)
        const popK = c.pop > 0 ? 1 - Math.cos((1 - c.pop / 0.7) * Math.PI * 1.5) * Math.exp(-(1 - c.pop / 0.7) * 2.5) : 1
        const k = up ? popK * (1 + 0.04 * Math.sin(t * 2.2 + c.i)) : 0.5
        // a camp that is up stands (a hop now and then); one that is cleared shows nothing but its timer
        const hop = up ? 0.12 + 0.16 * Math.abs(Math.sin(t * 1.8 + c.i * 1.3)) ** 3 : 0
        monPose(c.st, c.rad, up ? popK : c.st.bodies.has(c.st.cur) ? 0 : k, hop, up, t, c.i, c.g.position.x, c.g.position.z, cam)
        c.lb.set(!up && rem < 400 && (big || kind === 'scuttle') ? mmss(rem) : '', '#e8e2d0')
      }
      const tm = objTimers(r, t)
      if (tm.dragon) {
        const key = tm.dragon.kind === 'elder' ? 'elder' : DRAGON_KEY[tm.dragon.drake ?? ''] ?? 'fire'
        setPit(dragonPit, key, tm.dragon.left <= 0, t, cam, 0)
        dragonPit.lb.set(tm.dragon.left > 0 ? mmss(tm.dragon.left) : '', '#e8e2d0')
      }
      if (tm.top) {
        setPit(baronPit, tm.top.kind, tm.top.left <= 0, t, cam, 2)
        baronPit.lb.set(tm.top.left > 0 ? mmss(tm.top.left) : '', '#e0d0ff')
      }
    },
    dispose() { disposables.forEach((d) => d.dispose()) },
  }
}
