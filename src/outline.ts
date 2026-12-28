import type { BoxParams } from './model.ts'

export type Point = [x: number, y: number]
/** A point of an outline with its outward normal. */
export type RingPoint = [x: number, y: number, nx: number, ny: number]

/** Segments of a rounded corner per quarter turn. */
const QUARTER_SEGMENTS = 24
/** Sharp corners keep this tiny radius, so every ring has the same number of distinct points. */
const MIN_RADIUS = 0.01
/** How much of the corner radius a 45° cut loses at each end. */
export const CUT_LOSS = 2 - Math.SQRT2

/** What the outline needs to know: the parameters and the half sizes of the outer wall face. */
export interface OutlineSpec {
  params: BoxParams
  halfWidth: number
  halfLength: number
}

/** Corners of the polygon that the rounded outline is drawn around, counter-clockwise. */
function corners({ params: p, halfWidth, halfLength }: OutlineSpec): { polygon: Point[]; radius: number } {
  const half = Math.min(halfWidth, halfLength)
  // A radius of exactly half the side would make neighbouring corners share points.
  let radius = Math.min(p.cornerRadius, half - MIN_RADIUS)
  if (p.cutCorners) {
    // Rounder than this and the cuts, or the straight sides between them, would vanish.
    radius = Math.min(radius, (p.cornerCut - MIN_RADIUS) / CUT_LOSS, (half - p.cornerCut - MIN_RADIUS) / (1 - CUT_LOSS))
  }
  // Even a sharp corner starts with the tiny radius, so that offset 0 has exactly the asked size.
  radius = Math.max(radius, MIN_RADIUS)
  const a = halfWidth - radius
  const b = halfLength - radius
  if (!p.cutCorners) return { radius, polygon: [[a, b], [-a, b], [-a, -b], [a, -b]] }
  const c = p.cornerCut - radius * CUT_LOSS
  return {
    radius,
    polygon: [[a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b], [a, -b + c]],
  }
}

/**
 * The box outline seen from above, counter-clockwise, moved outwards by `offset`. Every offset
 * gives the same number of points. Null when nothing sensible is left of the shape.
 */
export function outlineAt(spec: OutlineSpec, offset: number): RingPoint[] | null {
  const { polygon, radius: cornerRadius } = corners(spec)
  const radius = Math.max(cornerRadius + offset, MIN_RADIUS)
  /** Once a corner is sharp, going further in moves the sides themselves. */
  const shift = cornerRadius + offset - radius
  /** Every corner turns by the same angle: 90°, or 45° when cut. */
  const turn = (2 * Math.PI) / polygon.length
  const centres = polygon.map(([x, y], i) => {
    const from = i * turn
    const reach = shift / Math.cos(turn / 2)
    return { x: x + reach * Math.cos(from + turn / 2), y: y + reach * Math.sin(from + turn / 2), from }
  })
  for (let i = 0; i < centres.length; i++) {
    const next = centres[(i + 1) % centres.length]
    const normal = (i + 1) * turn
    // Length of the side, measured along its own direction; negative when it has turned around.
    const along = -Math.sin(normal) * (next.x - centres[i].x) + Math.cos(normal) * (next.y - centres[i].y)
    if (!(along > MIN_RADIUS / 2)) return null
  }
  const steps = Math.round((turn / (Math.PI / 2)) * QUARTER_SEGMENTS)
  return centres.flatMap(({ x, y, from }) =>
    Array.from({ length: steps + 1 }, (_, i): RingPoint => {
      const angle = from + (turn * i) / steps
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle), Math.cos(angle), Math.sin(angle)]
    }),
  )
}
