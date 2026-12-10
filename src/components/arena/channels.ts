// Recall and teleport channels in the 3D view: a rotating rune on the ground, a column of light that rises while the channel runs, rising sparks, and a flash when it completes.
// A teleport also marks its destination from the start, like the game does. Pure presentation, driven by the recorded recalls and teleport events; a small pool of effect slots is reused.
import * as THREE from 'three'
import type { XY } from '../../engine/mapGeo'
import type { MatchResult } from '../../engine/matchSim'
import { W, world } from './scene'

const POOL = 10, SPARKS = 28, AFTER = 0.9
interface Chan { kind: 'recall' | 'tp'; start: number; end: number; idx: number; from?: XY; to?: XY }

const runeTexture = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256
  const c = cv.getContext('2d')!; c.translate(128, 128); c.strokeStyle = '#fff'; c.lineWidth = 5
  c.beginPath(); c.arc(0, 0, 118, 0, 7); c.stroke(); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 92, 0, 7); c.stroke()
  for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * Math.PI * 2); c.fillStyle = '#fff'; c.fillRect(-3, -118, 6, 26); c.beginPath(); c.moveTo(0, -84); c.lineTo(9, -66); c.lineTo(-9, -66); c.fill(); c.restore() }
  c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2; c.lineTo(Math.cos(a) * 62, Math.sin(a) * 62) } c.closePath(); c.stroke()
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 60, 0, 7); c.fill()
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t
}
const dotTexture = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32
  const c = cv.getContext('2d')!, g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(cv)
}
const beamTexture = () => {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128
  const c = cv.getContext('2d')!, g = c.createLinearGradient(0, 128, 0, 0)
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.6, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 4, 128)
  return new THREE.CanvasTexture(cv)
}

export interface Channels { group: THREE.Group; update(t: number, pos: XY[]): void; dispose(): void }

export function buildChannels(r: MatchResult): Channels {
  const group = new THREE.Group(), owned: { dispose(): void }[] = []
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x)
  const chans: Chan[] = [
    ...(r.recalls ?? []).map((rc): Chan => ({ kind: 'recall', start: rc.start, end: rc.end, idx: rc.idx })),
    ...r.events.filter((e) => e.type === 'tp' && e.from && e.dur !== undefined && e.killer !== undefined).map((e): Chan => ({ kind: 'tp', start: e.t, end: e.t + (e.dur as number), idx: e.killer as number, from: e.from as XY, to: [e.x, e.y] })),
  ].sort((a, b) => a.start - b.start)
  if (!chans.length) return { group, update() {}, dispose() {} }

  const rune = own(runeTexture()), beam = own(beamTexture()), dot = own(dotTexture())
  const discGeo = own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), beamGeo = own(new THREE.CylinderGeometry(1, 1.25, 1, 20, 1, true).translate(0, 0.5, 0)), ringGeo = own(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2))
  const mat = (map: THREE.Texture | null, additive = false) => own(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide }))
  const slots = Array.from({ length: POOL }, () => {
    const disc = new THREE.Mesh(discGeo, mat(rune)), dest = new THREE.Mesh(discGeo, mat(rune)), col = new THREE.Mesh(beamGeo, mat(beam)), flash = new THREE.Mesh(ringGeo, mat(null, true)), flash2 = new THREE.Mesh(ringGeo, mat(null, true))
    const sg = own(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3))
    const sparks = new THREE.Points(sg, own(new THREE.PointsMaterial({ map: dot, size: 1.7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })))
    sparks.frustumCulled = false
    const g = new THREE.Group(); g.visible = false; g.add(disc, col, flash, sparks); group.add(g)
    const g2 = new THREE.Group(); g2.visible = false; g2.add(dest, flash2); group.add(g2)
    return { g, g2, disc, dest, col, flash, flash2, sparks, used: -1, last: new THREE.Vector3() }
  })
  const RECALL = new THREE.Color(0x8fe8ff), TP = new THREE.Color(0xc27bff)
  const ease = (u: number) => 1 - (1 - u) * (1 - u)

  function update(t: number, pos: XY[]) {
    // hand out slots to the channels that are on (or just ended), release the others
    const on = new Set<number>()
    chans.forEach((c, i) => { if (t >= c.start && t < c.end + AFTER) on.add(i) })
    for (const s of slots) if (s.used >= 0 && !on.has(s.used)) { s.used = -1; s.g.visible = false; s.g2.visible = false }
    on.forEach((i) => { if (!slots.some((s) => s.used === i)) { const free = slots.find((s) => s.used < 0); if (free) free.used = i } })
    for (const s of slots) {
      if (s.used < 0) continue
      const c = chans[s.used], color = c.kind === 'tp' ? TP : RECALL, running = t < c.end
      const u = Math.max(0, Math.min(1, (t - c.start) / Math.max(0.5, c.end - c.start))), post = running ? 0 : (t - c.end) / AFTER
      // where it stands: the channelling champion (recall), the departure spot (teleport); after a recall completes the beam stays where he left
      if (running) {
        if (c.kind === 'tp') s.last.copy(world(c.from as XY)); else { const p = pos[c.idx]; s.last.set(p[0] * W, 0, p[1] * W) }
      }
      s.g.visible = true; s.g.position.set(s.last.x, 0, s.last.z)
      const pulse = 0.75 + 0.25 * Math.sin(t * 8 + s.used)
      // rune
      const dm = s.disc.material as THREE.MeshBasicMaterial; dm.color.copy(color); dm.opacity = running ? (0.35 + 0.5 * u) * pulse : 0.8 * (1 - post)
      s.disc.position.y = 0.7; s.disc.scale.setScalar(6.4 - 1 * u + (running ? 0 : post * 2)); s.disc.rotation.y = t * (1.2 + 2 * u)
      // column: rises while channelling, shoots up and fades at the end
      const cm = s.col.material as THREE.MeshBasicMaterial; cm.color.copy(color)
      const h = running ? 2 + 11 * ease(u) : 13 + 14 * post, rad = running ? 1.5 - 0.5 * u : 1 + post * 0.6
      s.col.scale.set(rad, h, rad); cm.opacity = running ? (0.45 + 0.4 * u) * pulse : 0.85 * (1 - post)
      // sparks: deterministic rising curls
      const attr = s.sparks.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let k = 0; k < SPARKS; k++) { const ph = (t * (0.5 + 0.7 * u) + k / SPARKS) % 1, a = k * 2.4 + t * (2 + 3 * u); attr.setXYZ(k, Math.cos(a) * 2.2 * (1 - ph * 0.7), ph * (running ? 9 : 9 + 8 * post), Math.sin(a) * 2.2 * (1 - ph * 0.7)) }
      attr.needsUpdate = true
      const sm = s.sparks.material as THREE.PointsMaterial; sm.color.copy(color); sm.opacity = running ? 0.4 + 0.6 * u : 1 - post
      // completion flash at the departure spot
      s.flash.visible = !running; if (!running) { const fm = s.flash.material as THREE.MeshBasicMaterial; fm.color.copy(color); fm.opacity = 0.9 * (1 - post); s.flash.scale.setScalar(1 + 9 * ease(post)); s.flash.position.y = 0.8 }
      // teleport destination: a marker that grows from the start, a big flash when it lands. A recall flashes at the fountain when it completes.
      s.g2.visible = c.kind === 'tp' || !running
      if (c.kind === 'tp') {
        const to = world(c.to as XY); s.g2.position.set(to.x, 0, to.z)
        const m = s.dest.material as THREE.MeshBasicMaterial; m.color.copy(color); m.opacity = running ? (0.2 + 0.5 * u) * pulse : 0.9 * (1 - post)
        s.dest.position.y = 0.7; s.dest.scale.setScalar(running ? 1.5 + 3.5 * u : 5 + 4 * post); s.dest.rotation.y = -t * 1.5
        s.flash2.visible = !running; if (!running) { const fm = s.flash2.material as THREE.MeshBasicMaterial; fm.color.copy(color); fm.opacity = 1 - post; s.flash2.scale.setScalar(2 + 14 * ease(post)); s.flash2.position.y = 0.8 }
      } else {
        s.dest.visible = false
        const p = pos[c.idx]; s.g2.position.set(p[0] * W, 0, p[1] * W)
        const fm = s.flash2.material as THREE.MeshBasicMaterial; fm.color.copy(color); fm.opacity = 0.9 * (1 - post); s.flash2.scale.setScalar(1 + 6 * ease(post)); s.flash2.position.y = 0.8; s.flash2.visible = true
      }
      s.dest.visible = c.kind === 'tp'
    }
  }
  return { group, update, dispose: () => owned.forEach((o) => o.dispose()) }
}
