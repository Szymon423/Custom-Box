import { CUT_LOSS, outlineAt, type OutlineSpec } from './outline.ts'
import { findHandleErrors } from './handle.ts'
import { countOpenings, hasOpenings, MAX_OPENINGS, openings } from './openings.ts'
import { beadProtrusion, plainWallRange } from './profile.ts'
import { hasRelief } from './relief.ts'

export const WALL_TYPES = ['smooth', 'ribs', 'waves', 'scallops', 'flutes', 'zigzag', 'honeycomb', 'slots'] as const

/** Everything that defines a box. All lengths are in millimetres. */
export interface BoxParams {
  /** Total size, edge beads included. */
  width: number
  length: number
  height: number
  /** Corner radius of the outer wall face, seen from above. */
  cornerRadius: number
  /** Cut the corners off at 45°. */
  cutCorners: boolean
  /** How much of each side a 45° corner cut takes away. */
  cornerCut: number
  wall: number
  floor: number
  wallType: (typeof WALL_TYPES)[number]
  /** How far ribs or waves stand out of the wall. They come on top of its thickness. */
  reliefDepth: number
  /** Wanted distance between ribs or waves; rounded so that they close around the box. */
  reliefSpacing: number
  /** Width of a honeycomb cell or a slot. */
  openingSize: number
  /** Width of the material between two openings. */
  openingGap: number
  /** Hand openings in two opposite sides, with a rim as thick as the beads. */
  handles: boolean
  /** On the left and right (x) or on the front and back (y). */
  handleSide: 'x' | 'y'
  handleWidth: number
  handleHeight: number
  handleRadius: number
  /** Distance from the top edge of the box down to the opening. */
  handleDrop: number
  /** A rounded tube around the edge, for stiffness and a nicer grip. */
  beadTop: boolean
  beadBottom: boolean
  beadDiameter: number
  /** Give the overhanging underside of the beads a 45° slope so it prints without supports. */
  beadSlope: boolean
}

export const DEFAULT_PARAMS: BoxParams = {
  width: 120,
  length: 80,
  height: 60,
  cornerRadius: 8,
  cutCorners: false,
  cornerCut: 15,
  wall: 1.6,
  floor: 1.6,
  wallType: 'smooth',
  reliefDepth: 2,
  reliefSpacing: 10,
  openingSize: 10,
  openingGap: 2.4,
  handles: false,
  handleSide: 'x',
  handleWidth: 50,
  handleHeight: 20,
  handleRadius: 10,
  handleDrop: 12,
  beadTop: true,
  beadBottom: true,
  beadDiameter: 2,
  beadSlope: true,
}

/** The wall and bead limits are Szymon's, from printing. */
export const LIMITS = {
  minWall: 1.6,
  minBead: 1,
  maxBead: 4,
  minRelief: 0.4,
  maxRelief: 5,
  minReliefSpacing: 3,
  minOpening: 3,
  minOpeningGap: 1.6,
} as const

/** Bambu Lab X2D, in mm. With both nozzles in use the reachable area is narrower. */
export const PRINTER = {
  name: 'Bambu Lab X2D',
  single: [256, 256, 260],
  dual: [235.5, 256, 256],
} as const

export type Size = [width: number, length: number, height: number]

/** How far the box stands out from its outer wall face along X and along Y. */
function reach(p: BoxParams): [x: number, y: number] {
  const around = p.beadTop || p.beadBottom ? beadProtrusion(p) : hasRelief(p) ? p.reliefDepth : 0
  const handles = Math.max(around, p.handles ? beadProtrusion(p) : 0)
  return p.handleSide === 'x' ? [handles, around] : [around, handles]
}

export function outlineSpec(p: BoxParams): OutlineSpec {
  const [x, y] = reach(p)
  return { params: p, halfWidth: p.width / 2 - x, halfLength: p.length / 2 - y }
}

/** The usable space inside. */
export function innerSize(p: BoxParams): Size {
  const { halfWidth, halfLength } = outlineSpec(p)
  return [2 * (halfWidth - p.wall), 2 * (halfLength - p.wall), p.height - p.floor]
}

const roundDown = (value: number) => Math.floor(value * 10 + 1e-6) / 10

/** Reasons the box cannot be built. Empty when it can. */
export function findErrors(p: BoxParams): string[] {
  if (!Object.values(p).every((value) => typeof value !== 'number' || Number.isFinite(value))) {
    return ['Every field needs a number.']
  }
  const errors: string[] = []
  const hasBead = p.beadTop || p.beadBottom || p.handles
  if (p.wall < LIMITS.minWall) errors.push(`The wall must be at least ${LIMITS.minWall} mm thick.`)
  if (p.floor < 0.2) errors.push('The floor must be at least 0.2 mm thick.')
  if (p.cornerRadius < 0) errors.push('The corner radius cannot be negative.')
  if (hasBead && (p.beadDiameter < LIMITS.minBead || p.beadDiameter > LIMITS.maxBead)) {
    errors.push(`The bead must be ${LIMITS.minBead} to ${LIMITS.maxBead} mm thick.`)
  }
  if (hasRelief(p)) {
    if (p.reliefDepth < LIMITS.minRelief || p.reliefDepth > LIMITS.maxRelief) {
      errors.push(`Ribs and waves must be ${LIMITS.minRelief} to ${LIMITS.maxRelief} mm deep.`)
    }
    if (p.reliefSpacing < LIMITS.minReliefSpacing) errors.push(`Ribs and waves must be at least ${LIMITS.minReliefSpacing} mm apart.`)
  }
  if (hasOpenings(p)) {
    if (p.openingSize < LIMITS.minOpening) errors.push(`Openings must be at least ${LIMITS.minOpening} mm wide.`)
    if (p.openingGap < LIMITS.minOpeningGap) errors.push(`The bars between openings must be at least ${LIMITS.minOpeningGap} mm wide.`)
  }
  if (errors.length > 0) return errors

  const inside = innerSize(p)
  const [from, to] = plainWallRange(p)
  if (inside[2] < 1 || to - from < 1 || (p.beadTop && inside[2] <= p.beadDiameter / 2)) {
    return ['The box is too low for its floor and beads.']
  }
  if (Math.min(inside[0], inside[1]) < 1) return ['The box is too narrow for its walls and beads.']

  const spec = outlineSpec(p)
  if (p.cutCorners) {
    // The cut gets shorter towards the inside, and the straight sides must survive between two cuts.
    const smallest = Math.ceil((p.wall * CUT_LOSS + 0.1) * 10) / 10
    const largest = roundDown(Math.min(spec.halfWidth, spec.halfLength) - p.wall * (Math.SQRT2 - 1) - 0.1)
    if (smallest > largest) return ['The box is too narrow for cut corners.']
    if (p.cornerCut < smallest || p.cornerCut > largest) {
      return [`The corner cut must be ${smallest} to ${largest} mm for this box.`]
    }
  }
  if (outlineAt(spec, -p.wall) === null) return ['The box is too narrow for its walls.']
  if (p.handles) {
    const problems = findHandleErrors(p, spec)
    if (problems.length > 0) return problems
  }
  if (hasOpenings(p)) {
    const count = countOpenings(openings(p, spec))
    if (count === 0) return ['No opening fits in the walls. Make the openings smaller or the box bigger.']
    if (count > MAX_OPENINGS) return [`That would be ${count} openings; the limit is ${MAX_OPENINGS}. Make them bigger or further apart.`]
    if (Math.min(inside[0], inside[1]) / 2 < p.openingSize / 4 + 1) return ['The box is too narrow for openings this wide.']
  }
  return []
}

/** Things that can be built but may print badly. */
export function findWarnings(p: BoxParams): string[] {
  const warnings: string[] = []
  const size: Size = [p.width, p.length, p.height]
  // The box may be turned by 90° on the bed.
  const fits = (bed: readonly number[]) =>
    size[2] <= bed[2] &&
    ((size[0] <= bed[0] && size[1] <= bed[1]) || (size[1] <= bed[0] && size[0] <= bed[1]))
  if (!fits(PRINTER.single)) warnings.push(`Too big for the ${PRINTER.name} (${PRINTER.single.join(' × ')} mm).`)
  else if (!fits(PRINTER.dual)) warnings.push('Fits only when printed with a single nozzle.')
  if (p.floor < 0.6) warnings.push('A floor under 0.6 mm is likely to be weak.')
  if ((p.beadTop || p.beadBottom) && !p.beadSlope && p.beadDiameter > 3) {
    warnings.push('Beads this thick may sag without the 45° underside.')
  }
  if (p.handles) {
    const bridge = p.handleWidth - 2 * Math.min(p.handleRadius, p.handleHeight / 2)
    if (bridge > 30) warnings.push(`The top of the handles is a ${Math.round(bridge)} mm bridge. It may need supports; a larger handle radius makes it shorter.`)
  }
  return warnings
}

/** Turn saved data of any age into parameters: unknown or missing values become the defaults. */
export function restoreParams(saved: unknown): BoxParams {
  const params: Record<string, unknown> = { ...DEFAULT_PARAMS }
  const source = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>
  const choices: Record<string, readonly string[]> = { wallType: WALL_TYPES, handleSide: ['x', 'y'] }
  for (const key of Object.keys(params)) {
    const value = source[key]
    if (typeof value !== typeof params[key]) continue
    if (choices[key] && !choices[key].includes(value as string)) continue
    params[key] = value
  }
  const p = params as unknown as BoxParams
  // Boxes saved before these limits existed.
  p.wall = Math.max(p.wall, LIMITS.minWall)
  p.beadDiameter = Math.min(Math.max(p.beadDiameter, LIMITS.minBead), LIMITS.maxBead)
  return p
}

const FILE_MARK = 'custom-box'
const FILE_VERSION = 1

/** The parameters as a JSON file that can be opened again. */
export function toJson(p: BoxParams): string {
  return `${JSON.stringify({ app: FILE_MARK, version: FILE_VERSION, params: p }, null, 2)}\n`
}

/** Read a saved JSON file. Throws with a message for the user when it is not one. */
export function fromJson(text: string): BoxParams {
  let file: { app?: unknown; version?: unknown; params?: unknown } | null
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (file?.app !== FILE_MARK || typeof file.params !== 'object' || file.params === null) {
    throw new Error('This file was not saved by Custom Box.')
  }
  if (typeof file.version !== 'number' || file.version > FILE_VERSION) {
    throw new Error('This file was saved by a newer version of Custom Box.')
  }
  return restoreParams(file.params)
}
