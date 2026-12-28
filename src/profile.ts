import type { BoxParams } from './model.ts'
import { hasRelief } from './relief.ts'

/** A point of the wall's cross-section: distance outwards from the outer wall face, and height. */
export type ProfilePoint = [offset: number, z: number]

/** Degrees per step of a bead's curve. */
const BEAD_STEP = 11.25
/** How far beads stand out beyond the crests of ribs or waves. */
const RELIEF_COVER = 0.3
/** Step along a bead's sloped underside where ribs or waves run into it. */
const SLOPE_STEP = 0.25

/**
 * How far a bead sticks out of the wall. The tube is centred on the outer wall face; a tube much
 * thicker than the wall moves further out, so that the inside of the box always stays flush.
 * It also stands a little further out than ribs or waves, so that these run into it.
 */
export function beadProtrusion(p: BoxParams): number {
  return Math.max(p.beadDiameter / 2, p.beadDiameter - p.wall, hasRelief(p) ? p.reliefDepth + RELIEF_COVER : 0)
}

function arc(offset: number, z: number, radius: number, from: number, to: number): ProfilePoint[] {
  const steps = Math.max(1, Math.round(Math.abs(to - from) / BEAD_STEP))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [offset + radius * Math.cos(angle), z + radius * Math.sin(angle)]
  })
}

/** The part of the height without beads. */
export function plainWallRange(p: BoxParams): [from: number, to: number] {
  const r = p.beadDiameter / 2
  // A sloped underside reaches lower than the tube: to where the slope meets the wall.
  const topBead = p.beadSlope ? r * Math.SQRT2 + beadProtrusion(p) : 2 * r
  return [p.beadBottom ? 2 * r : 0, p.beadTop ? p.height - topBead : p.height]
}

export interface WallProfile {
  /** Up along the outside, over the top edge, then down along the inside to the floor. */
  points: ProfilePoint[]
  /**
   * How far each point already stands out from the plain wall face. Ribs and waves show only where
   * they are higher than that, which lets them run into the beads. Null where there are none.
   */
  standsOut: (number | null)[]
}

/** The cross-section of the wall. New edge finishes belong here. */
export function wallProfile(p: BoxParams): WallProfile {
  const r = p.beadDiameter / 2
  /** Centre of a bead's round outer side. */
  const centre = beadProtrusion(p) - r
  const [faceStart, faceEnd] = plainWallRange(p)
  const points: ProfilePoint[] = []

  if (p.beadBottom) {
    if (p.beadSlope) points.push([centre + r * (Math.SQRT2 - 1), 0])
    points.push(...arc(centre, r, r, p.beadSlope ? -45 : -90, 90))
  }
  points.push([0, faceStart], [0, faceEnd])
  if (p.beadTop) {
    if (p.beadSlope && hasRelief(p)) {
      const out = centre + r * Math.SQRT1_2
      const steps = Math.ceil(out / SLOPE_STEP)
      for (let i = 1; i < steps; i++) points.push([(out * i) / steps, faceEnd + (out * i) / steps])
    }
    points.push(...arc(centre, p.height - r, r, p.beadSlope ? -45 : -90, 90))
    points.push(...arc(r - p.wall, p.height - r, r, 90, 180))
  } else {
    points.push([-p.wall, p.height])
  }
  points.push([-p.wall, p.floor])

  const distinct = points.filter((q, i) => i === 0 || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 1e-6)
  // Inside a bead the relief ends at the tube's centre, where the bead covers it completely.
  const reliefFrom = p.beadBottom ? r : 0
  const reliefTo = p.beadTop ? p.height - r : p.height
  const standsOut = distinct.map(([offset, z]): number | null => {
    // Points behind the outer face belong to the inside, which has to stay smooth.
    if (!hasRelief(p) || offset < -1e-6 || z < reliefFrom - 1e-6 || z > reliefTo + 1e-6) return null
    return Math.max(0, offset)
  })
  if (standsOut[0] === 0) {
    // Close the underside from the smooth outline; ribs are easier to add to it than to fill.
    distinct.unshift(distinct[0])
    standsOut.unshift(null)
  }
  return { points: distinct, standsOut }
}
