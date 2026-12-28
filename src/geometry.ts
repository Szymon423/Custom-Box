import type { Manifold, ManifoldToplevel, Mat4 } from 'manifold-3d'
import { handleParts, type HandleParts, type RawMesh } from './handle.ts'
import { findErrors, outlineSpec, type BoxParams } from './model.ts'
import { outlineAt } from './outline.ts'
import { openings, type Cutter } from './openings.ts'
import { wallProfile } from './profile.ts'
import { pointOn, sampleOutline } from './relief.ts'

export interface BoxMesh {
  /** x, y, z per vertex, in mm. The box stands on z = 0, centred on the origin. */
  positions: Float32Array
  /** Three vertex indices per triangle, counter-clockwise seen from outside. */
  triangles: Uint32Array
  /** Volume of material in mm³. */
  volume: number
}

/** The box as a solid. The caller must `delete()` it, since it lives in WASM memory. */
function buildSolid(wasm: ManifoldToplevel, p: BoxParams): Manifold {
  const spec = outlineSpec(p)
  const vertices: number[] = []
  const triangles: number[] = []
  const { points: profile, standsOut } = wallProfile(p)
  const widest = outlineAt(spec, 0)
  if (!widest) throw new Error('The outline does not fit.')
  const samples = sampleOutline(p, widest)
  /** The samples that are corners of the outline itself, one per outline point. */
  const cornerSamples = samples.flatMap((sample, i) => (sample.along === 0 ? [i] : []))

  // Only levels that show ribs or waves need all samples; the rest gets by with the outline's own
  // points. A level next to a patterned one keeps them all, so that the change happens where flat.
  const patterned = (level: number) => (standsOut[level] ?? null) !== null
  const levels = profile.map(([offset, z], level) => {
    const points = outlineAt(spec, offset)
    if (!points) throw new Error('The outline does not fit.')
    const dense = patterned(level) || patterned(level - 1) || patterned(level + 1)
    const start = vertices.length / 3
    const covered = standsOut[level]
    for (const sample of dense ? samples : cornerSamples.map((i) => samples[i])) {
      const [x, y, nx, ny] = pointOn(points, sample.segment, sample.along)
      const out = covered === null ? 0 : Math.max(0, sample.relief * p.reliefDepth - covered)
      vertices.push(x + nx * out, y + ny * out, z)
    }
    return { start, count: vertices.length / 3 - start, dense }
  })

  for (let level = 0; level < levels.length - 1; level++) {
    const [low, high] = [levels[level], levels[level + 1]]
    if (low.dense === high.dense) {
      for (let i = 0; i < low.count; i++) {
        const j = (i + 1) % low.count
        triangles.push(low.start + i, low.start + j, high.start + j, low.start + i, high.start + j, high.start + i)
      }
      continue
    }
    const [sparse, dense] = low.dense ? [high, low] : [low, high]
    const add = (a: number, b: number, c: number) => (low.dense ? triangles.push(a, c, b) : triangles.push(a, b, c))
    for (let i = 0; i < sparse.count; i++) {
      const j = (i + 1) % sparse.count
      const from = cornerSamples[i]
      const to = j === 0 ? dense.count : cornerSamples[j]
      for (let k = from; k < to; k++) add(sparse.start + i, dense.start + ((k + 1) % dense.count), dense.start + k)
      add(sparse.start + i, sparse.start + j, dense.start + (to % dense.count))
    }
  }
  // Close the underside and the floor with a fan around a centre point.
  const centre = vertices.length / 3
  vertices.push(0, 0, 0, 0, 0, p.floor)
  const [first, last] = [levels[0], levels[levels.length - 1]]
  for (let i = 0; i < first.count; i++) triangles.push(centre, first.start + ((i + 1) % first.count), first.start + i)
  for (let i = 0; i < last.count; i++) triangles.push(centre + 1, last.start + i, last.start + ((i + 1) % last.count))

  return toSolid(wasm, { vertices, triangles })
}

/** Throws unless the mesh is closed and consistently oriented. */
function toSolid(wasm: ManifoldToplevel, { vertices, triangles }: RawMesh): Manifold {
  return new wasm.Manifold(
    new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(vertices), triVerts: new Uint32Array(triangles) }),
  )
}

/** Cut the openings and handles out of a solid and add the handle rims. Takes over the solid and returns a new one. */
function cut(wasm: ManifoldToplevel, solid: Manifold, cutters: Cutter[], handles: HandleParts[]): Manifold {
  if (cutters.length === 0 && handles.length === 0) return solid
  const parts = [solid]
  try {
    for (const { origin, normal, depth, polygons } of cutters) {
      const flat = wasm.Manifold.extrude(polygons, depth)
      // Shape X runs along the wall, shape Y up, and the extrusion outwards.
      const matrix: Mat4 = [-normal[1], normal[0], 0, 0, 0, 0, 1, 0, normal[0], normal[1], 0, 0, origin[0], origin[1], 0, 1]
      parts.push(flat.transform(matrix))
      flat.delete()
    }
    for (const handle of handles) parts.push(toSolid(wasm, handle.cut))
    const open = wasm.Manifold.difference(parts)
    if (handles.length === 0) return open
    parts.push(open)
    const rims = handles.map((handle) => toSolid(wasm, handle.rim))
    parts.push(...rims)
    return wasm.Manifold.union([open, ...rims])
  } finally {
    for (const part of parts) part.delete()
  }
}

export function buildBox(wasm: ManifoldToplevel, p: BoxParams): BoxMesh {
  const errors = findErrors(p)
  if (errors.length > 0) throw new Error(errors.join(' '))
  const spec = outlineSpec(p)
  const cutters = openings(p, spec)
  const solid = cut(wasm, buildSolid(wasm, p), cutters, handleParts(p, spec))
  try {
    const mesh = solid.getMesh()
    return { positions: mesh.vertProperties, triangles: mesh.triVerts, volume: solid.volume() }
  } finally {
    solid.delete()
  }
}
