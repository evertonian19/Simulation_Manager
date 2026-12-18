import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import type { MatchResult } from '../../engine/matchSim'
import { BattleMap } from '../battlemap/BattleMap'
import { buildActors } from './actors'
import { Director } from './director'
import { buildChannels } from './channels'
import { buildFx } from './fx'
import { W, buildRift } from './scene'
import '../../styles/arena.css'

const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } }
const DIST_WIDE = 128, DIST_CLOSE = 24
const TILT = new THREE.Vector3(0, 0.74, 0.67).normalize() // camera sits south of its target, looking north
const TILT_TOP = new THREE.Vector3(0, 0.92, 0.39).normalize() // big-screen mode: almost straight down, like the real game's map view

/** 3D broadcast view of the rift. `timeRef` is the game clock (s). The camera follows the action by itself; dragging, scrolling or clicking the minimap takes it over. */
export function Arena3D({ result, timeRef, topDown = false, effects = true }: { result: MatchResult; timeRef: { current: number }; /** steeper, more top-down camera angle */ topDown?: boolean; /** kill / objective / recall effects (off for weak machines) */ effects?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const reasonEl = useRef<HTMLSpanElement>(null)
  const [ok] = useState(webglOk)
  const [auto, setAuto] = useState(true)
  const autoRef = useRef(true)
  const jump = useRef<{ x: number; z: number } | null>(null)
  const setMode = (a: boolean) => { autoRef.current = a; setAuto(a) }

  // the wide-view and effects switches are applied live: rebuilding the whole scene for a toggle re-fetched textures and stalled the page
  const topDownRef = useRef(topDown), effectsRef = useRef(effects), applyView = useRef<() => void>(() => {})
  useEffect(() => { topDownRef.current = topDown; effectsRef.current = effects; applyView.current() }, [topDown, effects])

  useEffect(() => {
    if (!ok) return
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1))
    renderer.setClearColor(0x2a3a33)
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; let shadowTick = 0; renderer.shadowMap.needsUpdate = true
    renderer.domElement.className = 'ar-canvas'
    el.insertBefore(renderer.domElement, el.firstChild)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x2a3a33, 130, 280)
    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400)
    const controls = new MapControls(camera, renderer.domElement)
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.45; controls.minDistance = 12; controls.maxDistance = 170
    const tgt = new THREE.Vector3(W / 2, 0, W * 0.52); let dist = DIST_WIDE
    const place = () => { camera.position.copy(tgt).addScaledVector(topDownRef.current ? TILT_TOP : TILT, dist); camera.lookAt(tgt); controls.target.copy(tgt) }
    place(); controls.update()
    controls.addEventListener('start', () => { if (autoRef.current) setMode(false) })

    const rift = buildRift(result); scene.add(rift.group)
    const actors = buildActors(result); scene.add(actors.group)
    const fx = buildFx(result), channels = buildChannels(result)
    scene.add(fx.group, channels.group)
    applyView.current = () => { fx.group.visible = channels.group.visible = effectsRef.current; place(); camMoved = true }
    const director = new Director()

    const fit = () => { const w = Math.max(200, el.clientWidth), h = Math.max(200, el.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
    fit(); const ro = new ResizeObserver(fit); ro.observe(el)

    // spring state for the automatic camera: a little overshoot on zoom changes gives the cuts some punch
    const vel = { x: 0, z: 0, d: 0 }
    const lastT = result.frames[result.frames.length - 1].t
    let raf = 0, prevNow = performance.now(), prevT = timeRef.current, shot = '', camMoved = true, lastDraw = 0
    const camKey = new THREE.Vector3(), camPrev = new THREE.Vector3()
    const loop = () => {
      const now = performance.now()
      // a paused or finished game with a settled camera has nothing new to draw: redraw twice a second (models and textures still arrive) instead of every frame
      if (Math.min(timeRef.current, lastT) === prevT && !camMoved && now - lastDraw < 500) { prevNow = now; raf = requestAnimationFrame(loop); return }
      lastDraw = now
      const dt = Math.min(0.1, (now - prevNow) / 1000); prevNow = now
      const t = Math.min(timeRef.current, lastT), f = result.frames[Math.min(result.frames.length - 1, Math.floor(t / 10))]
      if (++shadowTick % 3 === 0) renderer.shadowMap.needsUpdate = true // shadows refresh every third frame
      rift.update(f, t, camera.position)
      actors.update(t, dt, camera.position)
      fx.group.visible = channels.group.visible = effectsRef.current
      if (effectsRef.current) {
        channels.update(t, actors.pos)
        for (const d of actors.deaths) fx.minionDeath(d.x, d.z, d.side)
        fx.update(t, dt, actors.pos, result.parts.map((_, i) => !(t >= f.deadFrom[i] && t < f.respawnAt[i])))
      }

      if (jump.current) { tgt.set(jump.current.x, 0, jump.current.z); dist = Math.min(dist, 60); jump.current = null; place() }
      if (autoRef.current) {
        const s = director.next(result, t, actors.pos)
        if (s.reason !== shot) { shot = s.reason; if (reasonEl.current) reasonEl.current.textContent = s.reason }
        const goal = { x: s.cx * W, z: s.cy * W, d: DIST_WIDE + (DIST_CLOSE - DIST_WIDE) * s.zoom }
        if (Math.abs(t - prevT) > 12) { tgt.set(goal.x, 0, goal.z); dist = goal.d; vel.x = vel.z = vel.d = 0 } // skipped ahead: cut straight there
        else if (dt > 0) {
          const k = 26, c = 6.5 // under-damped spring
          vel.x += ((goal.x - tgt.x) * k - vel.x * c) * dt; vel.z += ((goal.z - tgt.z) * k - vel.z * c) * dt; vel.d += ((goal.d - dist) * k - vel.d * c) * dt
          tgt.x += vel.x * dt; tgt.z += vel.z * dt; dist = Math.max(12, dist + vel.d * dt)
        }
        place()
      } else controls.update()
      prevT = t
      camKey.copy(camera.position).addScaledVector(controls.target, 0.37); camMoved = camKey.distanceToSquared(camPrev) > 1e-6; camPrev.copy(camKey)

      renderer.render(scene, camera)

      // where the camera looks, on the corner map
      if (view.current) {
        const c = controls.target, d = camera.position.distanceTo(c), w = (2 * d * 0.384 * camera.aspect) / W, h = (2 * d * 0.384 * 1.35) / W
        const st = view.current.style; st.left = `${(c.x / W - w / 2) * 100}%`; st.top = `${(c.z / W - h / 2) * 100}%`; st.width = `${w * 100}%`; st.height = `${h * 100}%`
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); rift.dispose(); actors.dispose(); fx.dispose(); channels.dispose(); renderer.dispose(); renderer.domElement.remove() }
  }, [ok, result, timeRef])

  if (!ok) return <BattleMap result={result} timeRef={timeRef} />
  return (
    <div ref={host} className="ar-host">
      <div className="ar-tools">
        <span className="ar-shot"><i className={auto ? 'on' : ''} /><span ref={reasonEl}>전체 시야</span></span>
        <button type="button" className={auto ? 'on' : ''} onClick={() => setMode(true)}>🎥 {auto ? '자동 중계' : '자동 중계로 돌아가기'}</button>
      </div>
      <div className="ar-mini">
        <BattleMap result={result} timeRef={timeRef} mini onPick={(p) => { setMode(false); jump.current = { x: p[0] * W, z: p[1] * W } }} />
        <div ref={view} className="ar-view" />
      </div>
    </div>
  )
}
