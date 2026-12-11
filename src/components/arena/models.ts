// The game's own 3D models (CommunityDragon raw assets) for monsters and minions: .skn mesh parser, texture, size normalisation, cache.
// These files hold the bind pose only (no skeleton or animation files are published next to them), so motion elsewhere is procedural.
import * as THREE from 'three'

const BASE = 'https://raw.communitydragon.org/latest/game/assets/characters'
const u = (dir: string, file: string) => `${BASE}/${dir}/skins/base/${file}`

export interface ModelSpec { skn: string; tex: string; /** Height of the model in world units (the rift is 100 wide). */ size: number; /** Draw only these submeshes of the file (turrets carry several damage stages in one mesh). */ parts?: string[]; /** Dragons only: wings are spread flat in the bind pose; pull everything wider than the body in by this factor (0..1) so they read as folded. */ fold?: number; /** Extra turn (radians) so the face looks along +Z. */ yaw?: number }

export const MODELS: Record<string, ModelSpec> = {
  baron: { skn: u('sru_baron', 'sru_baron_base.skn'), tex: u('sru_baron', 'baron_base_tx_cm.png'), size: 17 },
  elder: { skn: u('sru_dragon_elder', 'sru_dragon_elder.skn'), tex: u('sru_dragon_elder', 'sru_dragon_elder_tx_cm.png'), size: 18, fold: 0.45 },
  water: { skn: u('sru_dragon_water', 'sru_dragon_water.skn'), tex: u('sru_dragon_water', 'sru_dragon_water_tx_cm.png'), size: 15, fold: 0.45 },
  air: { skn: u('sru_dragon_air', 'sru_dragon_air.skn'), tex: u('sru_dragon_air', 'sru_dragon_air_tx_cm.png'), size: 15, fold: 0.45 },
  hextech: { skn: u('sru_dragon_hextech', 'sru_dragon_hextech.skn'), tex: u('sru_dragon_hextech', 'sru_dragon_hextech_tx_cm.png'), size: 15, fold: 0.45 },
  chemtech: { skn: u('sru_dragon_chemtech', 'sru_dragon_chemtech.skn'), tex: u('sru_dragon_chemtech', 'sru_dragon_chemtech_tx_cm.png'), size: 15, fold: 0.45 },
  // fire and earth have no mesh of their own in the published files: the closest body with their own element texture
  fire: { skn: u('sru_dragon_air', 'sru_dragon_air.skn'), tex: u('sru_dragon_fire', 'sru_dragon_fire_tx_cm.png'), size: 15, fold: 0.45 },
  earth: { skn: u('sru_dragon_water', 'sru_dragon_water.skn'), tex: u('sru_dragon_earth', 'sru_dragon_earth_tx_cm_2.png'), size: 15, fold: 0.45 },
  herald: { skn: u('sru_riftherald', 'sru_riftherald_base.skn'), tex: u('sru_riftherald', 'sru_riftherald_base_main_tx_cm.png'), size: 7 },
  grub: { skn: u('sru_horde', 'sru_horde.skn'), tex: u('sru_horde', 'sru_horde_base_tx_cm.png'), size: 3.2 },
  blue: { skn: u('sru_blue', 'sru_blue.skn'), tex: u('sru_blue', 'sru_blue_base_tx_cm.png'), size: 6 },
  red: { skn: u('sru_red', 'sru_red.skn'), tex: u('sru_red', 'sru_red.png'), size: 6 },
  gromp: { skn: u('sru_gromp', 'sru_gromp.skn'), tex: u('sru_gromp', 'sru_gromp_base_tx_cm.png'), size: 4.5 },
  krugs: { skn: u('sru_krug', 'sru_krug.skn'), tex: u('sru_krug', 'sru_krug_base_tx_cm.png'), size: 4.5 },
  raptors: { skn: u('sru_razorbeak', 'sru_razorbeak.skn'), tex: u('sru_razorbeak', 'sru_razorbeak_tx_cm.png'), size: 3.8 },
  wolves: { skn: u('sru_murkwolf', 'sru_murkwolf.skn'), tex: u('sru_murkwolf', 'sru_murkwolf.png'), size: 3.8 },
  scuttle: { skn: u('sru_crab', 'sru_crab.skn'), tex: u('sru_crab', 'sru_crab_tx_cm.png'), size: 3.2 },
  // structures: one file holds every state (turret stages, intact / destroyed), `parts` picks what to draw; the red team has its own texture
  turretBlue: { skn: u('turret', 'turret_base.skn'), tex: u('turret', 'turret_tx_cm.png'), size: 10, parts: ['Base'] },
  turretRed: { skn: u('turret', 'turret_base.skn'), tex: u('turret', 'turret_tx_cm_red.png'), size: 10, parts: ['Base'] },
  turretRubble: { skn: u('turretrubble', 'turretrubble.skn'), tex: u('turretrubble', 'turretrubble_tx_cm.png'), size: 3 },
  inhibBlue: { skn: u('inhibitor', 'inhibitor.skn'), tex: u('inhibitor', 'inhibitor_tx_cm.png'), size: 7, parts: ['pally_inhib_texture'] },
  inhibRed: { skn: u('inhibitor', 'inhibitor.skn'), tex: u('inhibitor', 'inhibitor_tx_cm_red.png'), size: 7, parts: ['pally_inhib_texture'] },
  inhibBlueDown: { skn: u('inhibitor', 'inhibitor.skn'), tex: u('inhibitor', 'inhibitor_destroyed_cm.png'), size: 4, parts: ['Destroyed'] },
  inhibRedDown: { skn: u('inhibitor', 'inhibitor.skn'), tex: u('inhibitor', 'inhibitor_destroyed_cm_red.png'), size: 4, parts: ['Destroyed'] },
  nexusBlue: { skn: u('nexus', 'nexus.skn'), tex: u('nexus', 'nexus_tx_cm.png'), size: 14, parts: ['SRUAP_OrderNexus_Mat'] },
  nexusRed: { skn: u('nexus', 'nexus.skn'), tex: u('nexus', 'nexus_tx_cm_red.png'), size: 14, parts: ['SRUAP_OrderNexus_Mat'] },
  nexusBlueDown: { skn: u('nexus', 'nexus.skn'), tex: u('nexus', 'nexus_destroyed_tx_cm.png'), size: 8, parts: ['Destroyed'] },
  nexusRedDown: { skn: u('nexus', 'nexus.skn'), tex: u('nexus', 'nexus_destroyed_tx_cm_red.png'), size: 8, parts: ['Destroyed'] },
  // minions (the order models carry both colours: the red skin is a texture of its own)
  meleeBlue: { skn: u('sru_orderminionmelee', 'order_minion_melee.skn'), tex: u('sru_orderminionmelee', 'orderminion_melee_tx_cm.png'), size: 2.4 },
  meleeRed: { skn: u('sru_orderminionmelee', 'order_minion_melee.skn'), tex: u('sru_orderminionmelee', 'orderminion_melee_tx_cm_red.png'), size: 2.4 },
  casterBlue: { skn: u('sru_orderminionranged', 'order_minion_caster.skn'), tex: u('sru_orderminionranged', 'orderminion_caster_tx_cm.png'), size: 2.2 },
  casterRed: { skn: u('sru_orderminionranged', 'order_minion_caster.skn'), tex: u('sru_orderminionranged', 'orderminion_caster_tx_cm_red.png'), size: 2.2 },
  cannonBlue: { skn: u('sru_orderminionsiege', 'order_minion_siege.skn'), tex: u('sru_orderminionsiege', 'order_minion_siege_tx_cm.png'), size: 3 },
  cannonRed: { skn: u('sru_orderminionsiege', 'order_minion_siege.skn'), tex: u('sru_orderminionsiege', 'order_minion_siege_tx_cm_red.png'), size: 3 },
}

/** SKN 4.x: 12-byte header, 80 bytes per submesh, 20 bytes of counts, 40 bytes of bounds, then u16 indices and 52-byte vertices (position 0, normal 32, uv 44). */
export function parseSkn(buf: ArrayBuffer): THREE.BufferGeometry {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== 0x00112233) throw new Error('not a skn file')
  const major = dv.getUint16(4, true), subs = dv.getUint32(8, true)
  if (major < 4) throw new Error('unsupported skn version')
  let o = 12 + 80 * subs
  const indexCount = dv.getUint32(o + 4, true), vertexCount = dv.getUint32(o + 8, true), stride = dv.getUint32(o + 12, true)
  o += 20 + 40
  const parts: { name: string; start: number; count: number }[] = []
  for (let i = 0; i < subs; i++) { const so = 12 + 80 * i; let name = ''; for (let k = 0; k < 64; k++) { const c = dv.getUint8(so + k); if (!c) break; name += String.fromCharCode(c) } parts.push({ name, start: dv.getUint32(so + 72, true), count: dv.getUint32(so + 76, true) }) }
  const idx = new Uint16Array(indexCount)
  for (let i = 0; i < indexCount; i++) idx[i] = dv.getUint16(o + i * 2, true)
  const vs = o + indexCount * 2
  const pos = new Float32Array(vertexCount * 3), nor = new Float32Array(vertexCount * 3), uv = new Float32Array(vertexCount * 2)
  for (let i = 0; i < vertexCount; i++) {
    const p = vs + i * stride
    // the game is left-handed: mirror x, and turn the triangles round below
    pos[3 * i] = -dv.getFloat32(p, true); pos[3 * i + 1] = dv.getFloat32(p + 4, true); pos[3 * i + 2] = dv.getFloat32(p + 8, true)
    nor[3 * i] = -dv.getFloat32(p + 32, true); nor[3 * i + 1] = dv.getFloat32(p + 36, true); nor[3 * i + 2] = dv.getFloat32(p + 40, true)
    uv[2 * i] = dv.getFloat32(p + 44, true); uv[2 * i + 1] = 1 - dv.getFloat32(p + 48, true)
  }
  for (let i = 0; i < indexCount; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
  const g = new THREE.BufferGeometry()
  g.userData.parts = parts
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

export interface LoadedModel { geometry: THREE.BufferGeometry; map: THREE.Texture }
const loader = new THREE.TextureLoader().setCrossOrigin('anonymous')
const geoCache = new Map<string, Promise<THREE.BufferGeometry | null>>()
const loaded = new Map<string, LoadedModel>()
const waiting = new Map<string, ((m: LoadedModel) => void)[]>()

/** The geometry restricted to the named submeshes (index ranges are kept, vertices are shared). */
function onlyParts(g: THREE.BufferGeometry, names: string[]): THREE.BufferGeometry {
  const parts = g.userData.parts as { name: string; start: number; count: number }[], src = g.index!.array as Uint16Array, out: number[] = []
  for (const p of parts) if (names.includes(p.name)) for (let i = 0; i < p.count; i++) out.push(src[p.start + i])
  const c = g.clone(); c.setIndex(out); return c
}

/** Mesh centred on x/z, standing on y = 0, scaled so its height (or, for a flat and wide body, 0.55 of its width) is `size`. */
function normalised(g0: THREE.BufferGeometry, size: number, fold = 1): THREE.BufferGeometry {
  const g = g0.clone()
  if (fold < 1) { // keep the body (inner 22 % of the half-span), pull the wing tips in
    g.computeBoundingBox(); const hs = Math.max(g.boundingBox!.max.x, -g.boundingBox!.min.x), keep = hs * 0.22, pa = g.getAttribute('position')
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), ax = Math.abs(x); if (ax > keep) pa.setX(i, Math.sign(x) * (keep + (ax - keep) * fold)) }
    pa.needsUpdate = true
  }
  g.computeBoundingBox()
  const b = g.boundingBox!, d = b.getSize(new THREE.Vector3()), s = size / Math.max(d.y, 0.55 * Math.max(d.x, d.z), 1e-3)
  // the ground is the low 3 % of the body, not the single lowest point (a wing tip or tail must not lift the whole animal off the floor)
  const ys = Float32Array.from({ length: g.getAttribute('position').count }, (_, i) => g.getAttribute('position').getY(i)).sort(), floor = Math.min(ys[Math.floor(ys.length * 0.03)], b.min.y + (b.max.y - b.min.y) * 0.25)
  g.translate(-(b.min.x + b.max.x) / 2, -floor, -(b.min.z + b.max.z) / 2); g.scale(s, s, s); g.computeBoundingSphere()
  return g
}

/** Starts loading a model once; `cb` runs when it is ready (at once if it already is). A model that cannot be fetched never calls back, so the caller's fallback stays. */
export function withModel(key: string, cb: (m: LoadedModel) => void) {
  const hit = loaded.get(key); if (hit) return cb(hit)
  const list = waiting.get(key); if (list) return void list.push(cb)
  waiting.set(key, [cb])
  const spec = MODELS[key]
  let p = geoCache.get(spec.skn)
  if (!p) { p = fetch(spec.skn).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then(parseSkn).catch(() => null); geoCache.set(spec.skn, p) }
  p.then((raw0) => {
    if (!raw0) return
    const raw = spec.parts ? onlyParts(raw0, spec.parts) : raw0
    const map = loader.load(spec.tex); map.colorSpace = THREE.SRGBColorSpace
    const m = { geometry: normalised(raw, spec.size, spec.fold), map }
    loaded.set(key, m); waiting.get(key)?.forEach((f) => f(m)); waiting.delete(key)
  })
}
