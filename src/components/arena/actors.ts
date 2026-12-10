// The things that move: ten champions (icon discs with name, level and health bar), minions (instanced low-poly shapes), wards, recalls and teleports.
// Walk hops, sway and attack lunges are presentation only: the simulation has no hit points, so nothing here shows health.
import * as THREE from 'three'
import { CHAMP_BY_ID } from '../../data'
import { BASE, type XY } from '../../engine/mapGeo'
import type { MatchResult } from '../../engine/matchSim'
import { champPositions } from '../battlemap/champs'
import { minionsAt, type MinionKind } from '../battlemap/minions'
import { MINION_ART } from '../monsters'
import { MODELS, withModel } from './models'
import { lanePaths } from '../../engine/mapGeo'
import { shadowGeometry, standeeGeometry, standeeMaterials, yawToCamera } from './standee'
import { W, discSprite, labelSprite, world } from './scene'

const BLUE = 0x3b9cff, RED = 0xff4d5e
export const CHAMP_Y = 4.2

export interface Actors {
  group: THREE.Group
  /** Positions the camera director and effects read (map 0..1), refreshed by `update`. */
  pos: XY[]
  /** Minions that died since the previous `update` (world coordinates), for the effects layer. */
  deaths: { x: number; z: number; side: 'blue' | 'red' }[]
  update(t: number, dt: number, cam: THREE.Vector3): void
  dispose(): void
}

const REACH = 0.075 // map units: champions closer than this to an enemy are fighting

export function buildActors(r: MatchResult): Actors {
  const group = new THREE.Group()
  const owned: { dispose(): void }[] = []
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x)
  const lastT = r.frames[r.frames.length - 1].t

  // ---- champions ----
  const ringGeo = own(new THREE.RingGeometry(1.5, 1.9, 28)), padMat = { blue: own(new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.8, side: THREE.DoubleSide })), red: own(new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.8, side: THREE.DoubleSide })) }
  const champs = r.parts.map((p) => {
    const c = p.side === 'blue' ? BLUE : RED
    const g = new THREE.Group()
    const ring = new THREE.Mesh(ringGeo, padMat[p.side]); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08
    const d = discSprite(CHAMP_BY_ID[p.champId].icon, 4.4, c); d.group.position.y = CHAMP_Y
    const name = labelSprite(5.2); name.sprite.position.y = CHAMP_Y + 3.9; name.set(p.ign)
    const lvl = labelSprite(2.2); lvl.sprite.position.set(2, CHAMP_Y - 1.8, 0)
    g.add(ring, d.group, name.sprite, lvl.sprite); group.add(g)
    return { g, d, lvl, ring, side: p.side }
  })

  // ---- minions: real minion portraits on image standees, one instanced mesh per side and kind ----
  const CAP = 600
  const SIZE: Record<MinionKind, number> = { melee: 1.0, caster: 0.9, cannon: 1.3 } // disc radius in world units
  const mm = {} as Record<string, THREE.InstancedMesh>
  for (const side of ['blue', 'red'] as const) for (const kind of ['melee', 'caster', 'cannon'] as const) {
    const im = new THREE.InstancedMesh(standeeGeometry(), standeeMaterials(MINION_ART[side][kind], side === 'blue' ? 0x2f86e0 : 0xd8384c), CAP)
    im.count = 0; im.frustumCulled = false; group.add(im); mm[`${side}-${kind}`] = im
  }
  // the same minions as real game models once those have loaded (the standees above show until then)
  const mmModel: Record<string, THREE.InstancedMesh | undefined> = {}
  const modelKey = (side: string, kind: string) => `${kind}${side === 'blue' ? 'Blue' : 'Red'}`
  for (const side of ['blue', 'red'] as const) for (const kind of ['melee', 'caster', 'cannon'] as const) {
    const key = modelKey(side, kind)
    if (MODELS[key]) withModel(key, (mod) => { const im = new THREE.InstancedMesh(mod.geometry, own(new THREE.MeshLambertMaterial({ map: mod.map, emissive: 0x181818 })), CAP); im.count = 0; im.frustumCulled = false; group.add(im); mmModel[`${side}-${kind}`] = im })
  }
  /** Direction a minion marches: along its lane towards the enemy base. */
  const heading = (lane: 'TOP' | 'MID' | 'BOT', x: number, y: number): number => {
    const pts = lanePaths[lane]; let best = Infinity, ang = 0
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), d = Math.hypot(x - ax - u * dx, y - ay - u * dy)
      if (d < best) { best = d; ang = Math.atan2(dx, dy) }
    }
    return ang
  }
  const shadows = new THREE.InstancedMesh(shadowGeometry(), own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false })), CAP * 6)
  shadows.count = 0; shadows.frustumCulled = false; shadows.renderOrder = 1; group.add(shadows)

  // ---- wards, recalls, teleports ----
  const wardMat = { blue: own(new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.12, side: THREE.DoubleSide })), red: own(new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.12, side: THREE.DoubleSide })) }
  const wardGeo = own(new THREE.CircleGeometry(5.5, 24)), wardPost = own(new THREE.CylinderGeometry(0.15, 0.15, 1.6, 6))
  const wards = (r.wards ?? []).map((w) => {
    const g = new THREE.Group(); g.position.copy(world(w.at))
    const disc = new THREE.Mesh(wardGeo, wardMat[w.side]); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.06
    const post = new THREE.Mesh(wardPost, own(new THREE.MeshBasicMaterial({ color: w.control ? 0xff4fd8 : 0xf5e66a }))); post.position.y = 0.8
    g.add(disc, post); g.visible = false; group.add(g); return { g, w }
  })
  const recallGeo = own(new THREE.CylinderGeometry(1.8, 1.8, 1, 20, 1, true)), recallMat = own(new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }))
  const recalls = (r.recalls ?? []).map((rc) => { const m = new THREE.Mesh(recallGeo, recallMat); m.visible = false; group.add(m); return { m, rc } })
  const tpRing = own(new THREE.RingGeometry(1.4, 1.9, 24)), tpMat = own(new THREE.MeshBasicMaterial({ color: 0xbe78ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }))
  const tps = r.events.filter((e) => e.type === 'tp' && e.from && e.dur !== undefined).map((e) => {
    const m = new THREE.Mesh(tpRing, tpMat); m.rotation.x = -Math.PI / 2; m.visible = false; group.add(m)
    const beam = new THREE.Mesh(own(new THREE.CylinderGeometry(0.25, 0.25, 1, 6)), own(new THREE.MeshBasicMaterial({ color: 0xe1bfff }))); beam.visible = false; group.add(beam)
    return { m, beam, e }
  })

  const piles = new Map<string, { n: number; x: number; z: number; side: 'blue' | 'red' }>()
  const out: Actors = { group, pos: r.parts.map(() => [0.5, 0.5] as XY), deaths: [], update, dispose: () => owned.forEach((o) => o.dispose()) }
  const prev: XY[] = r.parts.map(() => [0.5, 0.5] as XY)
  const tmp = new THREE.Object3D()

  function update(tIn: number, dt: number, cam: THREE.Vector3) {
    const t = Math.min(tIn, lastT), f = r.frames[Math.min(r.frames.length - 1, Math.floor(t / 10))]
    const pos = champPositions(r, t)
    pos.forEach((p, i) => { out.pos[i] = p })
    r.parts.forEach((p, i) => {
      const c = champs[i], dead = t >= f.deadFrom[i] && t < f.respawnAt[i]
      const [px, pz] = dead ? [BASE[p.side][0] + ((p.idx % 5) - 2) * 0.028 + (p.side === 'blue' ? 0.02 : -0.02), BASE[p.side][1] + (p.side === 'blue' ? -0.05 : 0.05)] : pos[i]
      // a champion is "moving" when it has changed place since the last frame: the disc hops and sways while it walks
      const moved = Math.hypot(pos[i][0] - prev[i][0], pos[i][1] - prev[i][1]) * W
      prev[i] = pos[i]
      const walk = dead || dt <= 0 || moved > 3 ? 0 : Math.min(1, moved / (dt * 9))
      // next to an enemy it lunges at it about once a second, then springs back
      let lx = 0, lz = 0
      if (!dead) {
        let best = -1, bd = REACH
        for (let j = 0; j < pos.length; j++) { if (r.parts[j].side === p.side || (t >= f.deadFrom[j] && t < f.respawnAt[j])) continue; const d = Math.hypot(pos[j][0] - pos[i][0], pos[j][1] - pos[i][1]); if (d < bd) { bd = d; best = j } }
        if (best >= 0) {
          const ph = (t * 1.25 + i * 0.37) % 1, k = ph < 0.3 ? Math.sin((ph / 0.3) * Math.PI) : 0
          const dx = pos[best][0] - pos[i][0], dz = pos[best][1] - pos[i][1], len = Math.hypot(dx, dz) || 1
          lx = (dx / len) * k * 1.8; lz = (dz / len) * k * 1.8
        }
      }
      c.g.position.set(px * W + lx, 0, pz * W + lz)
      c.d.group.position.y = CHAMP_Y + walk * Math.abs(Math.sin(t * 9 + i)) * 0.7
      c.d.sprite.material.rotation = walk * Math.sin(t * 9 + i) * 0.12
      c.d.sprite.material.color.setScalar(dead ? 0.35 : 1); c.ring.visible = true
      c.lvl.set(String(f.level[i]), '#ffe9a8')
    })

    // minions
    const counts: Record<string, number> = {}
    for (const k in mm) counts[k] = 0
    let ns = 0
    const list = minionsAt(r, t)
    // a pile that is smaller than a moment ago lost minions at its front: report them (only while the clock runs normally, a skip must not fire a burst)
    out.deaths = []
    const now = new Map<string, { n: number; x: number; z: number; side: 'blue' | 'red' }>()
    for (const m of list) if (m.pile && !m.walking) { const q = now.get(m.pile); if (!q) now.set(m.pile, { n: 1, x: m.x * W, z: m.y * W, side: m.side }); else q.n++ }
    if (dt > 0 && dt < 1) for (const [key, was] of piles) { const q = now.get(key), lost = was.n - (q?.n ?? 0); for (let d = 0; d < Math.min(2, lost); d++) out.deaths.push({ x: was.x + (d ? 0.8 : 0), z: was.z, side: was.side }) }
    piles.clear(); now.forEach((v, k) => piles.set(k, v))
    list.forEach((m, n) => {
      const key = `${m.side}-${m.kind}`, x = m.x * W, z = m.y * W, rad = SIZE[m.kind], model = mmModel[key]
      if (model) {
        const i = counts[key]; if (i >= CAP) return
        counts[key] = i + 1
        const ph = t * (m.walking ? 7 : 11) + n * 1.7, hop = m.walking ? Math.abs(Math.sin(ph)) * 0.25 : 0, sq = m.walking ? 0 : Math.sin(ph) * 0.08
        const face = heading(m.lane, m.x, m.y)
        // marching: bounce and a little roll; fighting: lean into the blow
        tmp.position.set(x, hop, z)
        tmp.rotation.set(m.walking ? 0 : Math.max(0, Math.sin(ph)) * 0.25, face + (MODELS[modelKey(m.side, m.kind)].yaw ?? 0), Math.sin(ph) * (m.walking ? 0.1 : 0.04), 'YXZ')
        tmp.scale.set(1 - sq, 1 + sq, 1 - sq)
        tmp.updateMatrix(); model.setMatrixAt(i, tmp.matrix)
        tmp.position.set(x, 0.07, z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(rad * (0.9 - hop * 0.5)); tmp.updateMatrix(); shadows.setMatrixAt(ns++, tmp.matrix)
        return
      }
      const im = mm[key], i = counts[key]
      if (i >= CAP) return
      counts[key] = i + 1
      // walking minions hop and sway; the ones trading blows squash and stretch twice as fast
      const ph = t * (m.walking ? 7 : 11) + n * 1.7, hop = Math.abs(Math.sin(ph)) * (m.walking ? 0.35 : 0.2), sq = m.walking ? 0 : Math.sin(ph) * 0.1
      tmp.position.set(x, rad * 0.72 + 0.1 + hop, z)
      // stands up but leans back towards the camera so the picture can be read from above
      tmp.rotation.set(-0.8, yawToCamera(x, z, cam.x, cam.z), Math.sin(ph) * (m.walking ? 0.14 : 0.06), 'YXZ')
      tmp.scale.set(rad * (1 - sq), rad * (1 + sq), rad)
      tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix)
      tmp.position.set(x, 0.07, z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(rad * (0.9 - hop * 0.5)); tmp.updateMatrix(); shadows.setMatrixAt(ns++, tmp.matrix)
    })
    for (const k in mm) {
      const model = mmModel[k]
      if (model) { model.count = counts[k]; model.instanceMatrix.needsUpdate = true; mm[k].count = 0 } else { mm[k].count = counts[k]; mm[k].instanceMatrix.needsUpdate = true }
    }
    shadows.count = ns; shadows.instanceMatrix.needsUpdate = true

    // wards, recalls, teleports
    for (const w of wards) {
      const on = t >= w.w.t0 && t <= w.w.t1; w.g.visible = on
      if (on) { const fade = Math.min(1, (w.w.t1 - t) / 8); wardMat[w.w.side].opacity = 0.12 + 0.04 * fade }
    }
    for (const rc of recalls) {
      const on = t >= rc.rc.start && t <= rc.rc.end; rc.m.visible = on
      if (on) { const p = pos[rc.rc.idx], pr = (t - rc.rc.start) / (rc.rc.end - rc.rc.start); rc.m.position.set(p[0] * W, 1.5 * pr + 0.1, p[1] * W); rc.m.scale.set(1, 3 * pr + 0.2, 1) }
    }
    for (const tp of tps) {
      const e = tp.e, age = t - e.t, dur = e.dur ?? 0
      const on = age >= 0 && age < dur + 1.3
      tp.m.visible = on && age < dur; tp.beam.visible = on && age >= 3 && age < dur
      if (!on) continue
      const from = world(e.from as XY), to = world([e.x, e.y])
      if (age < 3) { tp.m.position.copy(from).setY(0.15); tp.m.scale.setScalar(1.6 - 0.9 * (age / 3)) }
      else if (age < dur) {
        const u = Math.max(0, Math.min(1, (age - 3) / Math.max(0.3, dur - 3))), head = from.clone().lerp(to, u).setY(2)
        const a = from.clone().setY(2), mid = a.clone().lerp(head, 0.5), len = a.distanceTo(head)
        tp.beam.position.copy(mid); tp.beam.scale.set(1, Math.max(0.01, len), 1); tp.beam.lookAt(head); tp.beam.rotateX(Math.PI / 2)
        tp.m.position.copy(to).setY(0.15); tp.m.scale.setScalar(1 + 0.2 * Math.sin(age * 6))
      }
    }
  }
  return out
}
