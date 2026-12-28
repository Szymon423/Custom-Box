import type { BoxParams } from './model.ts'
import { outlineAt, type OutlineSpec, type Point, type RingPoint } from './outline.ts'
import { beadProtrusion, plainWallRange } from './profile.ts'
import { axisStart, measure } from './relief.ts'

/** A wall bending more tightly than this (inner radius, mm) is no place for a handle. */
const MIN_BEND = 15
/** Longest step along the opening's edge, so the rim follows curved walls. */
const PATH_STEP = 2.5
const CORNER_STEPS = 12
const TUBE_STEPS = 6

/** How far the rim reaches from the edge of the opening over the wall. */
function rimReach(p: BoxParams): number {
  const r = p.beadDiameter / 2
  return p.beadSlope ? r + r * Math.SQRT2 + (beadProtrusion(p) - r) : 2 * r
}

/** Bottom and top of the opening. */
function openingRange(p: BoxParams): [from: number, to: number] {
  return [p.height - p.handleDrop - p.handleHeight, p.height - p.handleDrop]
}

/** The part of the wall taken by a handle and its rim: half its width, and its heights. */
export function handleArea(p: BoxParams): { half: number; from: number; to: number } {
  const [from, to] = openingRange(p)
  const reach = rimReach(p)
  return { half: p.handleWidth / 2 + reach, from: from - reach, to: to + reach }
}

/** Where the two handles are centred, as arc lengths along the inside of the wall. */
export function handleCentres(p: BoxParams, ring: RingPoint[]): number[] {
  const { lengths, total } = measure(ring)
  const first = axisStart(ring, lengths) + (p.handleSide === 'y' ? total / 4 : 0)
  return [first % total, (first + total / 2) % total]
}

/** Reasons the handles cannot be made. */
export function findHandleErrors(p: BoxParams, spec: OutlineSpec): string[] {
  const down = (value: number) => Math.floor(value * 10 + 1e-6) / 10
  if (p.handleWidth < 10 || p.handleHeight < 8) return ['A handle opening must be at least 10 mm wide and 8 mm high.']
  if (p.handleRadius < 0) return ['The handle corner radius cannot be negative.']
  if (Math.min(spec.halfWidth, spec.halfLength) - p.wall < 3) return ['The box is too narrow for handles.']

  const [lowest, highest] = plainWallRange(p)
  const reach = rimReach(p)
  const minDrop = Math.ceil((p.height - highest + reach + 0.5) * 10 - 1e-6) / 10
  if (p.handleDrop < minDrop) return [`The handles must be at least ${minDrop} mm below the top edge.`]
  const room = down(p.height - p.handleDrop - Math.max(lowest, p.floor) - reach - 0.5)
  if (p.handleHeight > room) {
    return [room < 8 ? 'The box is too low for handles this far from the top.' : `At this position the handles can be at most ${room} mm high.`]
  }

  const ring = outlineAt(spec, -p.wall)
  if (!ring) return ['The box is too narrow for handles.']
  const { lengths, radii, total } = measure(ring)
  const centre = handleCentres(p, ring)[0]
  let half = total / 4
  radii.forEach((radius, i) => {
    if (radius >= MIN_BEND) return
    for (const edge of [lengths[i], lengths[i + 1]]) {
      const apart = Math.abs(edge - centre) % total
      half = Math.min(half, apart, total - apart)
    }
  })
  const widest = down(2 * (half - reach - 0.5))
  if (p.handleWidth > widest) {
    return [widest < 10 ? 'There is no flat enough place for handles on these sides.' : `On these sides the handles can be at most ${widest} mm wide.`]
  }
  return []
}

export interface RawMesh {
  vertices: number[]
  triangles: number[]
}

/** What to take away from and then add to the box for one handle. */
export interface HandleParts {
  cut: RawMesh
  rim: RawMesh
}

/** The opening's edge moved outwards by `offset`: distance along the wall and height, counter-clockwise. */
function edge(p: BoxParams, offset: number): Point[] {
  const [from, to] = openingRange(p)
  const radius = Math.max(0.01, Math.min(p.handleRadius, p.handleWidth / 2 - 0.01, p.handleHeight / 2 - 0.01))
  const a = p.handleWidth / 2 - radius
  const b = p.handleHeight / 2 - radius
  const middle = (from + to) / 2
  const centres: Point[] = [[a, b], [-a, b], [-a, -b], [a, -b]]
  return centres.flatMap(([cx, cz], corner) => {
    const at = (x: number, z: number, angle: number): Point => [
      x + (radius + offset) * Math.cos(angle),
      middle + z + (radius + offset) * Math.sin(angle),
    ]
    const points = Array.from({ length: CORNER_STEPS + 1 }, (_, i) => at(cx, cz, ((corner + i / CORNER_STEPS) * Math.PI) / 2))
    // An even number of steps keeps a point in the middle of the side.
    const [nx, nz] = centres[(corner + 1) % 4]
    const steps = 2 * Math.ceil(Math.hypot(nx - cx, nz - cz) / PATH_STEP / 2)
    for (let i = 1; i < steps; i++) {
      points.push(at(cx + ((nx - cx) * i) / steps, cz + ((nz - cz) * i) / steps, ((corner + 1) * Math.PI) / 2))
    }
    return points
  })
}

/** Cross-section of the rim: distance from the opening's edge, and height above the outer wall face. */
function rimSection(p: BoxParams): Point[] {
  const r = p.beadDiameter / 2
  const centre = beadProtrusion(p) - r
  const arc = (w: number, from: number, to: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, i): Point => {
      const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
      return [r - r * Math.cos(angle), w + r * Math.sin(angle)]
    })
  // Same shape as the bead on the top edge. The far side ends inside the wall, to merge with it.
  const end = rimReach(p)
  const points = [
    ...arc(r - p.wall, -90, 0, TUBE_STEPS),
    ...arc(centre, 0, p.beadSlope ? 135 : 180, p.beadSlope ? 9 : 12),
    [end + (p.beadSlope ? p.wall / 2 : 0), -p.wall / 2] as Point,
  ]
  return points.filter((q, i) => i === 0 || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 1e-6)
}

export function handleParts(p: BoxParams, spec: OutlineSpec): HandleParts[] {
  const ring = outlineAt(spec, -p.wall)
  if (!p.handles || !ring) return []
  const { lengths, total } = measure(ring)

  return handleCentres(p, ring).map((centre) => {
    /** Bend a point from the flat drawing onto the wall; w runs from -wall (inside) to 0 (outside) and beyond. */
    const bend = (u: number, z: number, w: number): [number, number, number] => {
      const s = (centre + u + total) % total
      let i = 0
      while (i < ring.length - 1 && lengths[i + 1] <= s) i++
      const along = (s - lengths[i]) / (lengths[i + 1] - lengths[i])
      const next = ring[(i + 1) % ring.length]
      const mix = (axis: 0 | 1 | 2 | 3) => ring[i][axis] + (next[axis] - ring[i][axis]) * along
      const out = w + p.wall
      return [mix(0) + mix(2) * out, mix(1) + mix(3) * out, z]
    }

    /** A plug through the wall, shaped like the opening grown by `grow`. */
    const plug = (grow: number, from: number, to: number): RawMesh => {
      const path = edge(p, grow)
      const middle = p.height - p.handleDrop - p.handleHeight / 2
      const count = path.length
      const shrink = Math.ceil(Math.max(p.handleWidth, p.handleHeight) / 2 / PATH_STEP)
      const vertices: number[] = [...bend(0, middle, from)]
      const triangles: number[] = []
      const levels: [scale: number, w: number][] = []
      // Both ends are made of rings, so that they follow a curved wall as well.
      for (let i = 1; i <= shrink; i++) levels.push([i / shrink, from])
      for (let i = shrink; i >= 1; i--) levels.push([i / shrink, to])
      for (const [scale, w] of levels) {
        for (const [u, z] of path) vertices.push(...bend(u * scale, middle + (z - middle) * scale, w))
      }
      const last = vertices.length / 3
      vertices.push(...bend(0, middle, to))
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count
        triangles.push(0, 1 + j, 1 + i)
        for (let level = 0; level < levels.length - 1; level++) {
          const a = 1 + level * count
          const b = a + count
          triangles.push(a + i, a + j, b + j, a + i, b + j, b + i)
        }
        const a = 1 + (levels.length - 1) * count
        triangles.push(a + i, a + j, last)
      }
      return { vertices, triangles }
    }

    const section = rimSection(p)
    const rim: RawMesh = { vertices: [], triangles: [] }
    let count = 0
    for (const [offset, w] of section) {
      const path = edge(p, offset)
      count = path.length
      for (const [u, z] of path) rim.vertices.push(...bend(u, z, w))
    }
    for (let level = 0; level < section.length; level++) {
      const a = level * count
      const b = ((level + 1) % section.length) * count
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count
        rim.triangles.push(a + i, b + j, a + j, a + i, b + i, b + j)
      }
    }

    return { cut: plug(p.beadDiameter / 2, -p.wall - 1, beadProtrusion(p) + 1), rim }
  })
}
