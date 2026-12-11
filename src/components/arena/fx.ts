// Effects that make the fights feel alive: auto-attack projectiles between champions that stand next to each other, sparks on every hit,
// kill bursts with floating text, falling structures and epic-monster shock rings. Pure presentation: it only reads the finished match.
import * as THREE from 'three'
import { CAMPS, LANES, towerPos, type XY } from '../../engine/mapGeo'
import type { GameEvent, MatchResult } from '../../engine/matchSim'
import { W, labelSprite } from './scene'
import { CHAMP_Y } from './actors'

const BLUE = new THREE.Color(0x3b9cff), RED = new THREE.Color(0xff4d5e), WHITE = new THREE.Color(0xfff2c0), ORANGE = new THREE.Color(0xffa028)
const NP = 900, NPROJ = 24, NRING = 8, NTXT = 6
const RANGED = new Set(['MID', 'ADC', 'SUP'])
const REACH = 0.075 // map units: champions closer than this trade auto-attacks

export interface Fx { group: THREE.Group; /** A minion dies at map-world (x, z): a puff of team-coloured smoke and a few sparks. */ minionDeath(x: number, z: number, side: 'blue' | 'red'): void; update(t: number, dt: number, pos: XY[], alive: boolean[]): void; dispose(): void }

export function buildFx(r: MatchResult): Fx {
  const group = new THREE.Group()
  const owned: { dispose(): void }[] = []
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x)

  // ---- particles (one Points object, a ring buffer) ----
  const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pMax = new Float32Array(NP).fill(1)
  pLife.fill(0)
  const geo = own(new THREE.BufferGeometry())
  geo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(pCol, 3))
  const points = new THREE.Points(geo, own(new THREE.PointsMaterial({ size: 1.1, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })))
  points.frustumCulled = false; group.add(points)
  let head = 0
  const emit = (x: number, y: number, z: number, n: number, color: THREE.Color, speed: number, life: number, up = 0) => {
    for (let k = 0; k < n; k++) {
      const i = head; head = (head + 1) % NP
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2, s = speed * (0.3 + Math.random())
      pPos.set([x, y, z], i * 3); pVel.set([Math.cos(a) * s * Math.cos(e), Math.sin(e) * s + up, Math.sin(a) * s * Math.cos(e)], i * 3)
      pCol.set([color.r, color.g, color.b], i * 3); pLife[i] = pMax[i] = life * (0.6 + Math.random() * 0.6)
    }
  }

  // ---- projectiles ----
  const projGeo = own(new THREE.SphereGeometry(0.45, 8, 6))
  const projs = Array.from({ length: NPROJ }, () => {
    const m = new THREE.Mesh(projGeo, own(new THREE.MeshBasicMaterial({ color: 0xffffff }))); m.visible = false; group.add(m)
    return { m, from: new THREE.Vector3(), to: new THREE.Vector3(), age: 0, dur: 0.3, on: false, color: WHITE }
  })
  const fire = (from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color) => {
    const p = projs.find((q) => !q.on); if (!p) return
    p.from.copy(from); p.to.copy(to); p.age = 0; p.dur = Math.max(0.12, Math.min(0.4, from.distanceTo(to) / 55)); p.on = true; p.color = color; (p.m.material as THREE.MeshBasicMaterial).color.copy(color); p.m.visible = true
  }

  // ---- shock rings (flat) ----
  const ringGeo = own(new THREE.RingGeometry(0.85, 1, 40))
  const rings = Array.from({ length: NRING }, () => {
    const m = new THREE.Mesh(ringGeo, own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthWrite: false }))); m.rotation.x = -Math.PI / 2; m.visible = false; group.add(m)
    return { m, age: 0, dur: 1, max: 10, on: false }
  })
  const ring = (x: number, z: number, color: THREE.Color, max: number, dur: number) => {
    const q = rings.find((s) => !s.on) ?? rings[0]; q.age = 0; q.dur = dur; q.max = max; q.on = true; q.m.position.set(x, 0.3, z); (q.m.material as THREE.MeshBasicMaterial).color.copy(color); q.m.visible = true
  }

  // ---- floating texts ----
  const texts = Array.from({ length: NTXT }, () => { const l = labelSprite(8); l.sprite.visible = false; group.add(l.sprite); return { l, age: 0, on: false, y0: 0 } })
  const text = (x: number, z: number, s: string, color: string) => {
    const q = texts.find((u) => !u.on) ?? texts[0]; q.age = 0; q.on = true; q.l.set(s, color); const stack = texts.filter((u) => u.on && u !== q).length; q.y0 = CHAMP_Y + 5 + stack * 2.4; q.l.sprite.position.set(x, q.y0, z); q.l.sprite.visible = true
  }

  const lastT = r.frames[r.frames.length - 1].t
  const events = [...r.events].sort((a, b) => a.t - b.t)
  const kills = events.filter((e) => e.type === 'kill')
  const fightsNow = new Map<number, number>() // champion index -> next attack time
  let prevT = -1
  const campWasUp: boolean[] = CAMPS.map(() => true)

  const onEvent = (e: GameEvent) => {
    const x = e.x * W, z = e.y * W, col = e.side === 'blue' ? BLUE : RED
    if (e.type === 'kill') {
      emit(x, CHAMP_Y, z, 70, col, 14, 0.9, 4); emit(x, CHAMP_Y, z, 30, WHITE, 9, 0.6, 3); ring(x, z, col, 9, 0.8)
      // a kill that lands within 10 s of the previous one by the same side is a multi-kill
      const sameRun = kills.filter((k) => k.side === e.side && k.t <= e.t && e.t - k.t <= 10).length
      text(x, z, sameRun >= 5 ? 'PENTAKILL' : sameRun === 4 ? 'QUADRA KILL' : sameRun === 3 ? 'TRIPLE KILL' : sameRun === 2 ? 'DOUBLE KILL' : 'KILL', sameRun >= 2 ? '#ffd84a' : e.side === 'blue' ? '#7cc0ff' : '#ff8c99')
    } else if (e.type === 'tower' || e.type === 'inhib' || e.type === 'nexus') {
      emit(x, 3, z, 160, ORANGE, 18, 1.4, 6); emit(x, 3, z, 60, WHITE, 12, 1, 5); ring(x, z, ORANGE, e.type === 'nexus' ? 22 : 13, 1.1)
      text(x, z, e.type === 'tower' ? '타워 파괴' : e.type === 'inhib' ? '억제기 파괴' : '넥서스 파괴', '#ffc470')
    } else if (['dragon', 'baron', 'elder', 'herald', 'grubs'].includes(e.type)) {
      emit(x, 4, z, 120, col, 16, 1.4, 8); ring(x, z, col, 16, 1.4); ring(x, z, WHITE, 9, 1)
    }
  }

  const minionDeath = (x: number, z: number, side: 'blue' | 'red') => { emit(x, 1.2, z, 9, side === 'blue' ? BLUE : RED, 3.5, 0.7, 2.2); emit(x, 1.2, z, 5, WHITE, 5, 0.4, 1.5) }

  // ---- tower shots: a standing turret fires a bright bolt at an enemy champion inside its range, a pulse about every 1.3 s ----
  const TOW = (['blue', 'red'] as const).flatMap((side) => LANES.flatMap((_, li) => [0, 1, 2].map((tier) => ({ side, li, tier, p: towerPos(side, LANES[li], tier) }))))
  const boltGeo = own(new THREE.CylinderGeometry(0.16, 0.16, 1, 6)); boltGeo.translate(0, 0.5, 0); boltGeo.rotateX(Math.PI / 2) // a unit-long bar along +z
  const bolts = TOW.map((tw) => { const m = new THREE.Mesh(boltGeo, own(new THREE.MeshBasicMaterial({ color: tw.side === 'blue' ? 0x7fd0ff : 0xff7a6a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }))); m.visible = false; m.frustumCulled = false; group.add(m); return m })
  const towerShots = (t: number, fr: MatchResult['frames'][number], pos: XY[], alive: boolean[], moving: boolean) => {
    TOW.forEach((tw, k) => {
      const m = bolts[k], up = fr.towerDown[tw.side][tw.li] <= tw.tier
      let tgt = -1, bd = 0.085
      if (up) r.parts.forEach((pt, i) => { if (pt.side === tw.side || !alive[i]) return; const d = Math.hypot(pos[i][0] - tw.p[0], pos[i][1] - tw.p[1]); if (d < bd) { bd = d; tgt = i } })
      const ph = (t * 0.77 + k * 0.31) % 1
      if (tgt < 0 || ph > 0.22) { m.visible = false; return }
      const x0 = tw.p[0] * W, z0 = tw.p[1] * W, x1 = pos[tgt][0] * W, z1 = pos[tgt][1] * W, y0 = 8.5, y1 = CHAMP_Y
      m.visible = true; m.position.set(x0, y0, z0); m.lookAt(x1, y1, z1)
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), f = Math.min(1, ph / 0.1); m.scale.set(1 + (1 - f) * 2, 1 + (1 - f) * 2, len * f)
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - Math.max(0, (ph - 0.12) / 0.1))
      if (moving && ph > 0.1 && ph < 0.12) emit(x1, y1, z1, 14, tw.side === 'blue' ? BLUE : RED, 7, 0.4, 2)
    })
  }

  function update(tIn: number, dt: number, pos: XY[], alive: boolean[]) {
    const t = Math.min(tIn, lastT), moving = prevT >= 0 && t !== prevT
    const step = moving ? dt : 0
    // events crossed since the last frame (a jump in time must not replay a whole game of effects)
    if (prevT >= 0 && t > prevT && t - prevT < 2) for (const e of events) if (e.t > prevT && e.t <= t) onEvent(e)
    if (!moving) fightsNow.clear()
    // a jungle camp that was up and is now cleared bursts into sparks (only when the clock runs normally, so a skip does not fire all of them)
    const fr = r.frames[Math.min(r.frames.length - 1, Math.floor(t / 10))]
    towerShots(t, fr, pos, alive, moving)
    CAMPS.forEach((c, i) => {
      const up = fr.campUp[i] <= t
      if (campWasUp[i] && !up && moving && t - prevT < 2) { const big = c.kind === 'blue' || c.kind === 'red'; emit(c.pos[0] * W, 3, c.pos[1] * W, big ? 60 : 30, c.side === 'blue' ? BLUE : c.side === 'red' ? RED : WHITE, 10, 0.8, 4) }
      campWasUp[i] = up
    })

    // auto-attacks: every living champion next to an enemy shoots (ranged) or hits (melee) about once a second
    if (moving && t - prevT < 2) {
      for (let i = 0; i < pos.length; i++) {
        if (!alive[i]) continue
        let best = -1, bd = REACH
        for (let j = 0; j < pos.length; j++) { if (!alive[j] || r.parts[j].side === r.parts[i].side) continue; const d = Math.hypot(pos[j][0] - pos[i][0], pos[j][1] - pos[i][1]); if (d < bd) { bd = d; best = j } }
        if (best < 0) continue
        if ((fightsNow.get(i) ?? 0) > t) continue
        fightsNow.set(i, t + 0.75 + ((i * 37) % 10) / 40)
        const a = new THREE.Vector3(pos[i][0] * W, CHAMP_Y, pos[i][1] * W), b = new THREE.Vector3(pos[best][0] * W, CHAMP_Y, pos[best][1] * W)
        const col = r.parts[i].side === 'blue' ? BLUE : RED
        if (RANGED.has(r.parts[i].role)) fire(a, b, col)
        else { emit(b.x, CHAMP_Y, b.z, 12, WHITE, 8, 0.35, 1); emit(b.x, CHAMP_Y, b.z, 8, col, 6, 0.3) }
      }
    } else if (!moving) fightsNow.clear()

    for (const p of projs) {
      if (!p.on) continue
      p.age += step; const u = Math.min(1, p.age / p.dur)
      p.m.position.lerpVectors(p.from, p.to, u); p.m.position.y += Math.sin(u * Math.PI) * 0.6
      if (u >= 1) { p.on = false; p.m.visible = false; emit(p.to.x, CHAMP_Y, p.to.z, 10, p.color, 7, 0.35, 1) }
    }
    for (const q of rings) {
      if (!q.on) continue
      q.age += step; const u = q.age / q.dur
      if (u >= 1) { q.on = false; q.m.visible = false; continue }
      q.m.scale.setScalar(1 + q.max * (1 - (1 - u) * (1 - u))); (q.m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - u)
    }
    for (const q of texts) {
      if (!q.on) continue
      q.age += step; const u = q.age / 2.2
      if (u >= 1) { q.on = false; q.l.sprite.visible = false; continue }
      q.l.sprite.position.y = q.y0 + u * 4; q.l.sprite.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3
      q.l.sprite.scale.set(8 * (u < 0.1 ? 0.5 + 5 * u : 1), 2 * (u < 0.1 ? 0.5 + 5 * u : 1), 1)
    }
    // particles
    for (let i = 0; i < NP; i++) {
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -50; continue }
      pLife[i] -= step
      pVel[i * 3 + 1] -= 22 * step
      pPos[i * 3] += pVel[i * 3] * step; pPos[i * 3 + 1] += pVel[i * 3 + 1] * step; pPos[i * 3 + 2] += pVel[i * 3 + 2] * step
      if (pPos[i * 3 + 1] < 0.1) { pPos[i * 3 + 1] = 0.1; pVel[i * 3 + 1] *= -0.3 }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true
    prevT = t
  }
  return { group, minionDeath, update, dispose: () => owned.forEach((o) => o.dispose()) }
}
