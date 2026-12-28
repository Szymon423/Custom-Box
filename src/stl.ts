import type { BoxMesh } from './geometry.ts'

/** Binary STL. The format has no units; slicers read it as millimetres. */
export function toStl({ positions, triangles }: BoxMesh): Uint8Array {
  const count = triangles.length / 3
  const bytes = new Uint8Array(84 + count * 50)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('Custom Box, millimetres'))
  view.setUint32(80, count, true)

  for (let t = 0; t < count; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = triangles[t * 3 + k] * 3
      return [positions[v], positions[v + 1], positions[v + 2]]
    })
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const size = Math.hypot(...normal) || 1
    const values = [...normal.map((n) => n / size), ...a, ...b, ...c]
    values.forEach((value, i) => view.setFloat32(84 + t * 50 + i * 4, value, true))
  }
  return bytes
}
