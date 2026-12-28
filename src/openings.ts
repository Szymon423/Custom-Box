import { handleArea, handleCentres } from './handle.ts'
import type { BoxParams } from './model.ts'
import { outlineAt, type OutlineSpec, type Point } from './outline.ts'
import { plainWallRange } from './profile.ts'
import { axisStart, measure, pointOn } from './relief.ts'

export const hasOpenings = (p: BoxParams) => p.wallType === 'honeycomb' || p.wallType === 'slots'

/** The least solid wall between the openings and an edge, a bead or a corner. */
const MIN_BORDER = 3
/** Slots longer than this are split, so the bars between them stay stiff. */
const MAX_SLOT = 60
/** More than this and every change of a slider would take too long. */
export const MAX_OPENINGS = 4000

/** Openings cut straight through the wall in one direction. */
export interface Cutter {
  /** Start of the cut, inside the box, on z = 0. */
  origin: Point
  /** Direction of the cut, outwards. */
  normal: Point
  depth: number
  /** Opening shapes: distance along the wall and height, counter-clockwise. */
  polygons: Point[][]
}

/** One row or column position of the pattern: height, and whether it is moved by half a repeat. */
interface Row {
  z: number
  shifted: boolean
}

/** Shape and heights of the openings. Their tips point up, so they print without supports. */
function pattern(p: BoxParams): { shape: Point[]; rows: Row[] } {
  const border = Math.max(MIN_BORDER, p.openingGap)
  const [bottom, top] = plainWallRange(p)
  const from = Math.max(bottom, p.floor) + border
  const available = top - border - from
  const middle = from + available / 2
  const half = p.openingSize / 2

  if (p.wallType === 'honeycomb') {
    const tip = p.openingSize / Math.sqrt(3)
    const pitch = ((p.openingSize + p.openingGap) * Math.sqrt(3)) / 2
    const count = Math.max(0, Math.floor((available - 2 * tip) / pitch + 1e-9) + 1)
    return {
      shape: [[half, -tip / 2], [half, tip / 2], [0, tip], [-half, tip / 2], [-half, -tip / 2], [0, -tip]],
      rows: Array.from({ length: count }, (_, i) => ({ z: middle + (i - (count - 1) / 2) * pitch, shifted: i % 2 === 1 })),
    }
  }
  const count = Math.max(1, Math.ceil(available / MAX_SLOT))
  const slot = (available - (count - 1) * border) / count
  const straight = slot / 2 - half
  // Shorter than this it is no longer a slot.
  if (straight < half / 2) return { shape: [], rows: [] }
  return {
    shape: [[half, -straight], [half, straight], [0, slot / 2], [-half, straight], [-half, -straight], [0, -slot / 2]],
    rows: Array.from({ length: count }, (_, i) => ({ z: from + slot / 2 + i * (slot + border), shifted: false })),
  }
}

/** All openings of the wall. */
export function openings(p: BoxParams, spec: OutlineSpec): Cutter[] {
  const ring = outlineAt(spec, -p.wall)
  if (!hasOpenings(p) || !ring) return []
  const { shape, rows } = pattern(p)
  if (rows.length === 0) return []
  const pitch = p.openingSize + p.openingGap
  const place = (u: number, z: number): Point[] => shape.map(([x, y]) => [x + u, y + z])
  const cutter = (x: number, y: number, normal: Point, back: number, polygons: Point[][]): Cutter => ({
    origin: [x - normal[0] * back, y - normal[1] * back],
    normal,
    depth: back + p.wall + 1,
    polygons,
  })

  const { lengths, total, radii } = measure(ring)
  const centres = p.handles ? handleCentres(p, ring) : []
  const area = handleArea(p)
  /** Whether an opening centred at this arc length and height keeps clear of the handles. */
  const isClear = (s: number, z: number) => {
    const zs = shape.map((point) => z + point[1])
    if (Math.min(...zs) > area.to + p.openingGap || Math.max(...zs) < area.from - p.openingGap) return true
    return centres.every((centre) => {
      const apart = Math.abs(s - centre) % total
      return Math.min(apart, total - apart) > area.half + p.openingGap + p.openingSize / 2
    })
  }
  const tightest = 1.5 * pitch

  if (radii.every((radius) => radius >= tightest)) {
    // Round enough to run the pattern all the way around. Half steps carry the shifted rows.
    const halfSteps = 4 * Math.floor(total / pitch / 2)
    const start = axisStart(ring, lengths)
    const cutters: Cutter[] = []
    for (let k = 0; k < halfSteps; k++) {
      const s = (start + (k / halfSteps) * total) % total
      const inColumn = rows.filter((row) => row.shifted === (k % 2 === 1) && isClear(s, row.z))
      if (inColumn.length === 0) continue
      const segment = Math.max(0, lengths.findIndex((length) => length > s) - 1)
      const [x, y, nx, ny] = pointOn(ring, segment, (s - lengths[segment]) / (lengths[segment + 1] - lengths[segment]))
      // The wall curves away from a straight cut, so start further inside.
      const back = p.openingSize / 4 + 0.5
      cutters.push(cutter(x, y, [nx, ny], back, inColumn.map((row) => place(0, row.z))))
    }
    return cutters
  }

  // Otherwise fill each flat side and leave the corners solid.
  const border = Math.max(MIN_BORDER, p.openingGap)
  return ring.flatMap((a, i) => {
    if (radii[i] !== Infinity) return []
    const b = ring[(i + 1) % ring.length]
    const available = lengths[i + 1] - lengths[i] - 2 * border
    const count = Math.floor((available - p.openingSize) / pitch + 1e-9) + 1
    if (count < 1) return []
    const polygons = rows.flatMap((row) => {
      const inRow = row.shifted ? count - 1 : count
      const middle = (lengths[i] + lengths[i + 1]) / 2
      return Array.from({ length: inRow }, (_, k) => (k - (inRow - 1) / 2) * pitch)
        .filter((u) => isClear(middle + u, row.z))
        .map((u) => place(u, row.z))
    })
    if (polygons.length === 0) return []
    return [cutter((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, [a[2], a[3]], 0.4, polygons)]
  })
}

export const countOpenings = (cutters: Cutter[]) => cutters.reduce((sum, cutter) => sum + cutter.polygons.length, 0)
