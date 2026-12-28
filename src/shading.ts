import type { BoxMesh } from './geometry.ts'

/** Faces meeting at less than this angle look like one smooth surface. */
const CREASE = Math.cos(Math.PI / 6)

/**
 * Separate triangles with normals for display. Each normal averages the faces around a point by
 * their area, so that a flat wall stays flat next to the tiny faces of a bead.
 */
export function shade({ positions, triangles }: BoxMesh): { positions: Float32Array; normals: Float32Array } {
  const corners = triangles.length
  const count = corners / 3
  const outPositions = new Float32Array(corners * 3)
  const outNormals = new Float32Array(corners * 3)
  /** Direction of each face, and its area. */
  const faces = new Float32Array(count * 4)
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [triangles[t * 3] * 3, triangles[t * 3 + 1] * 3, triangles[t * 3 + 2] * 3]
    const ux = positions[b] - positions[a]
    const uy = positions[b + 1] - positions[a + 1]
    const uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a]
    const vy = positions[c + 1] - positions[a + 1]
    const vz = positions[c + 2] - positions[a + 2]
    const x = uy * vz - uz * vy
    const y = uz * vx - ux * vz
    const z = ux * vy - uy * vx
    const size = Math.sqrt(x * x + y * y + z * z)
    const scale = size > 0 ? 1 / size : 0
    faces.set([x * scale, y * scale, z * scale, size], t * 4)
  }

  // The faces around each point, as one list with a start per point.
  const starts = new Uint32Array(positions.length / 3 + 1)
  for (const point of triangles) starts[point + 1]++
  for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1]
  const filled = starts.slice()
  const around = new Uint32Array(corners)
  for (let i = 0; i < corners; i++) around[filled[triangles[i]]++] = Math.floor(i / 3)

  for (let i = 0; i < corners; i++) {
    const own = Math.floor(i / 3) * 4
    const point = triangles[i]
    let x = 0
    let y = 0
    let z = 0
    for (let k = starts[point]; k < starts[point + 1]; k++) {
      const face = around[k] * 4
      const alike = faces[own] * faces[face] + faces[own + 1] * faces[face + 1] + faces[own + 2] * faces[face + 2]
      if (alike < CREASE) continue
      const area = faces[face + 3]
      x += faces[face] * area
      y += faces[face + 1] * area
      z += faces[face + 2] * area
    }
    const size = Math.sqrt(x * x + y * y + z * z) || 1
    outNormals[i * 3] = x / size
    outNormals[i * 3 + 1] = y / size
    outNormals[i * 3 + 2] = z / size
    outPositions[i * 3] = positions[point * 3]
    outPositions[i * 3 + 1] = positions[point * 3 + 1]
    outPositions[i * 3 + 2] = positions[point * 3 + 2]
  }
  return { positions: outPositions, normals: outNormals }
}
