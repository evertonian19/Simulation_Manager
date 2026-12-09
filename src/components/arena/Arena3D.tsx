import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import type { MatchResult } from '../../engine/matchSim'
import { BattleMap } from '../battlemap/BattleMap'
import { buildActors } from './actors'
import { W, buildRift } from './scene'
import '../../styles/arena.css'

const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } }

/** 3D broadcast view of the rift. `timeRef` is the game clock (s). Falls back to the flat map when WebGL is missing. */
export function Arena3D({ result, timeRef }: { result: MatchResult; timeRef: { current: number } }) {
  const host = useRef<HTMLDivElement>(null)
  const [ok] = useState(webglOk)

  useEffect(() => {
    if (!ok) return
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setClearColor(0x070b09)
    renderer.domElement.className = 'ar-canvas'
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x070b09, 90, 190)
    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400)
    camera.position.set(W * 0.5, 100, W * 1.28); camera.lookAt(W / 2, 0, W * 0.52)
    const controls = new MapControls(camera, renderer.domElement)
    controls.target.set(W / 2, 0, W * 0.52); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.45; controls.minDistance = 12; controls.maxDistance = 170
    controls.update()

    const rift = buildRift(result); scene.add(rift.group)
    const actors = buildActors(result); scene.add(actors.group)

    const fit = () => { const w = Math.max(200, el.clientWidth), h = Math.max(200, el.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
    fit(); const ro = new ResizeObserver(fit); ro.observe(el)

    const lastT = result.frames[result.frames.length - 1].t
    let raf = 0, prevNow = performance.now()
    const loop = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - prevNow) / 1000); prevNow = now
      const t = Math.min(timeRef.current, lastT), f = result.frames[Math.min(result.frames.length - 1, Math.floor(t / 10))]
      rift.update(f, t)
      actors.update(t, dt)
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); rift.dispose(); actors.dispose(); renderer.dispose(); renderer.domElement.remove() }
  }, [ok, result, timeRef])

  if (!ok) return <BattleMap result={result} timeRef={timeRef} />
  return <div ref={host} className="ar-host" />
}
