import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { BoxMesh } from './geometry.ts'
import { createGizmo } from './gizmo.ts'
import { PRINTER } from './model.ts'
import { shade } from './shading.ts'

/** The 3D view. Draws only when something changed, which matters if WebGL runs without a GPU. */
export class Preview {
  private root: HTMLElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 5000)
  private controls: OrbitControls
  private box = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({ color: '#e0913f', roughness: 0.65 }),
  )
  private queued = false
  private turnGizmo: (camera: THREE.Quaternion) => void

  constructor(root: HTMLElement) {
    this.root = root
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(window.devicePixelRatio)
    root.append(this.renderer.domElement)

    // Millimetres with z up, as in slicers.
    this.camera.up.set(0, 0, 1)
    const sky = new THREE.HemisphereLight('#ffffff', '#8a8f98', 1.8)
    sky.position.set(0, 0, 1)
    this.scene.add(sky)
    // Lights travel with the camera, so the side being looked at is never dark.
    const key = new THREE.DirectionalLight('#ffffff', 2)
    key.position.set(-0.6, 0.7, 1.4)
    this.camera.add(key, key.target)
    this.scene.add(this.camera, this.box)

    const [bedX, bedY] = PRINTER.single
    const bed = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#8b98a5', transparent: true, opacity: 0.35 }))
    const lines: number[] = []
    for (let i = 0; i <= 8; i++) {
      const [x, y] = [bedX * (i / 8 - 0.5), bedY * (i / 8 - 0.5)]
      lines.push(x, -bedY / 2, 0, x, bedY / 2, 0, -bedX / 2, y, 0, bedX / 2, y, 0)
    }
    bed.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
    // Just under the box, so the grid does not flicker through its underside.
    bed.position.z = -0.1
    this.scene.add(bed)

    this.turnGizmo = createGizmo(root, (direction) => this.lookFrom(direction))
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.addEventListener('change', () => this.draw())
    new ResizeObserver(() => this.resize()).observe(root)
    this.resize()
  }

  show(mesh: BoxMesh): void {
    const { positions, normals } = shade(mesh)
    this.box.geometry.dispose()
    this.box.geometry = new THREE.BufferGeometry()
    this.box.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.box.geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    this.box.geometry.computeBoundingSphere()
    this.draw()
  }

  /** Show the whole box from the front, slightly from above. */
  resetView(): void {
    const sphere = this.box.geometry.boundingSphere
    if (!sphere) return
    const halfAngle = (this.camera.fov / 2) * (Math.PI / 180)
    const narrow = Math.atan(Math.tan(halfAngle) * Math.min(1, this.camera.aspect))
    const distance = (sphere.radius / Math.sin(narrow)) * 1.1
    this.controls.target.copy(sphere.center)
    this.camera.position.set(0.55, -1, 0.8).normalize().multiplyScalar(distance).add(sphere.center)
    this.controls.update()
    this.draw()
  }

  /** Look at the same spot from the same distance, but from another side. */
  private lookFrom(direction: THREE.Vector3): void {
    const { target } = this.controls
    const distance = this.camera.position.distanceTo(target)
    // Exactly from above or below, "up" would be undefined; a hair to the front keeps X to the right.
    const from = direction.clone().add(new THREE.Vector3(0, direction.z === 0 ? 0 : -1e-4, 0)).normalize()
    this.camera.position.copy(target).addScaledVector(from, distance)
    this.controls.update()
    this.draw()
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera)
    this.turnGizmo(this.camera.quaternion)
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.root
    if (clientWidth === 0 || clientHeight === 0) return
    this.renderer.setSize(clientWidth, clientHeight)
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    // Resizing clears the canvas; drawing right away avoids a blank flash.
    this.render()
  }

  private draw(): void {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => {
      this.queued = false
      this.render()
    })
  }
}
