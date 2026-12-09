// Image standees: a real in-game portrait mounted on a thick disc that stands on the ground and turns to the camera (yaw only).
// The game's own 3D models cannot be used in a browser, so the picture gets depth from the disc's thickness, its rim colour, lighting and a ground shadow.
import * as THREE from 'three'

const loader = new THREE.TextureLoader().setCrossOrigin('anonymous')

/** Unit-radius disc, thickness 0.28, front face towards +Z, centre at the origin. */
let geo: THREE.CylinderGeometry | undefined
export const standeeGeometry = () => {
  if (geo) return geo
  geo = new THREE.CylinderGeometry(1, 1, 0.28, 36, 1, false)
  geo.rotateX(Math.PI / 2) // caps now face +Z / -Z
  return geo
}

const faceTex = new Map<string, THREE.Texture>()
/** Cached picture texture (mirrored in u: the cylinder cap maps the image the other way round). */
export function standeeTexture(url: string): THREE.Texture {
  standeeMaterials(url, 0)
  return faceTex.get(url)!
}

/** [rim, front picture, back] materials for the disc. The front texture is flipped so the picture is upright and not mirrored. */
export function standeeMaterials(url: string, rim: number): THREE.Material[] {
  let t = faceTex.get(url)
  if (!t) { t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(-1, 1); t.offset.set(1, 0); faceTex.set(url, t) }
  return [
    new THREE.MeshLambertMaterial({ color: rim }),
    new THREE.MeshLambertMaterial({ map: t, transparent: true, emissive: 0x303030 }),
    new THREE.MeshLambertMaterial({ color: new THREE.Color(rim).multiplyScalar(0.5) }),
  ]
}

let shadowGeo: THREE.CircleGeometry | undefined
export const shadowGeometry = () => (shadowGeo ??= new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2))

/** Yaw that turns a standee at (x, z) towards the camera. */
export const yawToCamera = (x: number, z: number, camX: number, camZ: number) => Math.atan2(camX - x, camZ - z)
