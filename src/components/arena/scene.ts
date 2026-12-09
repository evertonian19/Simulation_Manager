// Static and slowly changing parts of the 3D rift: ground, jungle walls, towers, inhibitors, nexus, camps and the two pits.
// Map coordinates (0..1, y down, blue base bottom-left) become world X = x * W, Z = y * W, so the default camera looks north from the blue side.
import * as THREE from 'three'
import { BASE, CAMPS, LANES, OBJ_POS, towerPos, type XY } from '../../engine/mapGeo'
import type { Frame, MatchResult } from '../../engine/matchSim'
import { mmss, objTimers } from '../../engine/objTimers'
import { WALK_N, WALK_ROWS } from '../../engine/walkMask'
import { DRAGON_KEY, MONSTER_ART } from '../monsters'
import { buildStaticMap } from '../battlemap/staticLayer'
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

  // ground
  const ground = new THREE.Mesh(own(new THREE.PlaneGeometry(W, W)), own(new THREE.MeshLambertMaterial({ map: own((() => { const t = new THREE.CanvasTexture(buildStaticMap(2048)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t })()) })))
  ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, W / 2)
  group.add(ground)
  // a slab under and around the map so the camera never sees the void
  const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(W * 4, W * 4)), own(new THREE.MeshLambertMaterial({ color: 0x0b120e })))
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, -0.05, W / 2); group.add(floor)

  // jungle walls: every blocked cell is a low-poly rock whose height depends on the cell (no RNG, same every game)
  const cell = W / WALK_N, blocked: [number, number][] = []
  WALK_ROWS.forEach((row, y) => { for (let x = 0; x < WALK_N; x++) if (row.charCodeAt(x) !== 49) blocked.push([x, y]) })
  const rocks = new THREE.InstancedMesh(own(new THREE.BoxGeometry(cell, 1, cell)), own(new THREE.MeshLambertMaterial({ color: 0x2c3a2f, flatShading: true })), blocked.length)
  const m = new THREE.Matrix4(), col = new THREE.Color()
  blocked.forEach(([x, y], i) => {
    const h = 0.9 + ((x * 7 + y * 13) % 5) * 0.45
    const edge = x === 0 || y === 0 || x === WALK_N - 1 || y === WALK_N - 1
    m.makeScale(1, edge ? 2.4 : h, 1).setPosition((x + 0.5) * cell, (edge ? 2.4 : h) / 2, (y + 0.5) * cell)
    rocks.setMatrixAt(i, m)
    rocks.setColorAt(i, col.setHSL(0.36, 0.2, 0.17 + ((x * 3 + y * 5) % 4) * 0.025))
  })
  rocks.instanceMatrix.needsUpdate = true; if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true
  group.add(rocks)

  group.add(new THREE.HemisphereLight(0xcfe3ff, 0x1c2a20, 1.5))
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9); sun.position.set(-40, 80, 60); group.add(sun)

  // structures
  type Struct = { mesh: THREE.Object3D; ruin: THREE.Object3D; side: 'blue' | 'red'; lane: number; tier: number | 'nexus' }
  const structs: Struct[] = []
  const stone = own(new THREE.MeshLambertMaterial({ color: 0x8a8e96, flatShading: true }))
  const rubble = own(new THREE.MeshLambertMaterial({ color: 0x3b3b40, flatShading: true }))
  const towerGeo = own(new THREE.CylinderGeometry(0.9, 1.3, 5, 8)), topGeo = own(new THREE.OctahedronGeometry(0.9)), inhGeo = own(new THREE.OctahedronGeometry(1.5)), nexGeo = own(new THREE.IcosahedronGeometry(3))
  const rubbleGeo = own(new THREE.DodecahedronGeometry(1.3))
  const glow = (c: number) => own(new THREE.MeshBasicMaterial({ color: c }))
  const spinners: THREE.Object3D[] = []
  for (const side of ['blue', 'red'] as const) {
    const c = side === 'blue' ? BLUE : RED
    const nexus = new THREE.Group()
    const base = new THREE.Mesh(own(new THREE.CylinderGeometry(4.2, 4.8, 1, 10)), stone); base.position.y = 0.5
    const crystal = new THREE.Mesh(nexGeo, glow(c)); crystal.position.y = 5; spinners.push(crystal)
    nexus.add(base, crystal); nexus.position.copy(world(BASE[side]))
    const nr = new THREE.Mesh(rubbleGeo, rubble); nr.scale.set(2.5, 1, 2.5); nr.position.copy(nexus.position); nr.position.y = 0.6
    group.add(nexus, nr); structs.push({ mesh: nexus, ruin: nr, side, lane: 0, tier: 'nexus' })
    LANES.forEach((l, li) => {
      for (let tier = 0; tier < 3; tier++) {
        const p = towerPos(side, l, tier)
        const tw = new THREE.Group()
        const body = new THREE.Mesh(towerGeo, stone); body.position.y = 2.5
        const top = new THREE.Mesh(topGeo, glow(c)); top.position.y = 5.9; spinners.push(top)
        tw.add(body, top); tw.position.copy(world(p))
        const ru = new THREE.Mesh(rubbleGeo, rubble); ru.position.copy(tw.position); ru.position.y = 0.5
        group.add(tw, ru); structs.push({ mesh: tw, ruin: ru, side, lane: li, tier })
        if (tier === 2) {
          const b = BASE[side], ip: XY = [p[0] + (b[0] - p[0]) * 0.1, p[1] + (b[1] - p[1]) * 0.1]
          const inh = new THREE.Mesh(inhGeo, glow(c)); inh.position.copy(world(ip, 1.8)); spinners.push(inh)
          const ir = new THREE.Mesh(rubbleGeo, rubble); ir.position.copy(world(ip, 0.4)); ir.scale.setScalar(0.7)
          group.add(inh, ir); structs.push({ mesh: inh, ruin: ir, side, lane: li, tier: 3 })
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
  const camps = CAMPS.map((c, i) => {
    const big = c.kind === 'blue' || c.kind === 'red', ring = c.side === 'blue' ? BLUE : c.side === 'red' ? RED : 0x7fd8ff
    const g = new THREE.Group(); g.position.copy(world(c.pos))
    const st = mkStanding(MONSTER_ART[c.kind], ring, g)
    const rad = big ? 2.6 : c.kind === 'scuttle' ? 1.9 : 2.0
    const lb = labelSprite(3.4); lb.sprite.position.y = rad * 2 + 1.2
    g.add(lb.sprite); group.add(g)
    return { g, st, lb, i, rad, wasUp: true, pop: 0 }
  })
  const pit = (p: XY, ring: number) => {
    const g = new THREE.Group(); g.position.copy(world(p))
    const st = mkStanding(MONSTER_ART.grub, ring, g)
    const lb = labelSprite(4.5); lb.sprite.position.y = 12
    g.add(lb.sprite); group.add(g)
    return { g, st, lb, url: '' }
  }
  const dragonPit = pit(OBJ_POS.dragon, 0xc8aa6e), baronPit = pit(OBJ_POS.baron, 0xa35cff)
  const PIT_RAD: Record<string, number> = { baron: 5.6, herald: 3.6, grub: 2.2, elder: 5.0, fire: 4.6, earth: 4.6, water: 4.6, air: 4.6, hextech: 4.6, chemtech: 4.6 }
  const setPit = (o: ReturnType<typeof pit>, key: string, up: boolean, t: number, cam: THREE.Vector3, seed: number) => {
    if (o.url !== key) { o.url = key; (o.st.mats[1] as THREE.MeshLambertMaterial).map = standeeTexture(MONSTER_ART[key]); o.st.mats[1].needsUpdate = true }
    ;(o.st.mats[1] as THREE.MeshLambertMaterial).color.setScalar(up ? 1 : 0.3)
    // up: slow breathing and now and then a roar (a bigger swell); down: the dim silhouette of what comes next
    const roar = up ? Math.max(0, Math.sin(t * 0.9 + seed)) ** 6 * 0.18 : 0
    const k = (up ? 1 + 0.03 * Math.sin(t * 2 + seed) + roar : 0.62), bob = up ? 0.25 + 0.2 * Math.sin(t * 1.6 + seed) : 0
    pose(o.st, PIT_RAD[key] ?? 4, k, bob, o.g.position.x, o.g.position.z, cam)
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
        ;(c.st.mats[1] as THREE.MeshLambertMaterial).color.setScalar(up ? 1 : 0.3)
        pose(c.st, c.rad, k, up ? 0.15 + 0.18 * Math.abs(Math.sin(t * 1.8 + c.i * 1.3)) : 0, c.g.position.x, c.g.position.z, cam)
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
