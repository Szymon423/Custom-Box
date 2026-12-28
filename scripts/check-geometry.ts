// Builds many boxes and checks the exported STL itself: closed, right size, right volume.
// Without arguments it splits the boxes over a few processes; `<part> <parts>` runs one share.
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import initManifold from 'manifold-3d'
import { buildBox } from '../src/geometry.ts'
import { DEFAULT_PARAMS, findErrors, fromJson, innerSize, outlineSpec, toJson, WALL_TYPES, type BoxParams } from '../src/model.ts'
import { countOpenings, hasOpenings, openings } from '../src/openings.ts'
import { outlineAt } from '../src/outline.ts'
import { wallProfile } from '../src/profile.ts'
import { toStl } from '../src/stl.ts'

const [part, parts] = process.argv.slice(2).map(Number)
if (!parts) {
  const count = Math.max(1, Math.min(12, availableParallelism() >> 1))
  const codes = await Promise.all(
    Array.from({ length: count }, (_, i) => new Promise<number | null>((resolve) => {
      spawn(process.execPath, [process.argv[1], String(i), String(count)], { stdio: 'inherit' }).on('close', resolve)
    })),
  )
  const ok = codes.every((code) => code === 0)
  console.log(ok ? 'All parts passed' : 'SOME PARTS FAILED')
  process.exit(ok ? 0 : 1)
}

const wasm = await initManifold()
wasm.setup()
let picked = 0
let seen = 0
let checked = 0
let refused = 0
let failed = 0

/** Things a closed mesh does not reveal: a folded outline, or a wall that lost its thickness. */
function checkShape(p: BoxParams, positions: Float32Array): string[] {
  const problems: string[] = []
  const spec = outlineSpec(p)
  for (const offset of new Set(wallProfile(p).points.map((point) => point[0]))) {
    const ring = outlineAt(spec, offset)!
    const convex = ring.every((b, i) => {
      const a = ring[(i + ring.length - 1) % ring.length]
      const c = ring[(i + 1) % ring.length]
      return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > -1e-9
    })
    if (!convex) problems.push('folded outline')
  }
  if (hasOpenings(p) || p.handles) return problems
  // Up to the middle of the top bead no point may lie within the wall or dent the inside.
  const [width, length] = innerSize(p)
  const top = p.height - (p.beadTop ? p.beadDiameter / 2 : 0) + 0.001
  for (let v = 0; v < positions.length; v += 3) {
    const [x, y, z] = positions.subarray(v, v + 3)
    if (z < p.floor + 0.01 || z > top) continue
    const out = Math.max(Math.abs(x) - width / 2, Math.abs(y) - length / 2)
    if (out > 0.01 && out < p.wall - 0.01 && z < p.height - 0.01) {
      // Next to the corners a point of the outer face can be this close to the inner size in both directions.
      const nearCorner = Math.abs(x) > spec.halfWidth - cornerZone(p) && Math.abs(y) > spec.halfLength - cornerZone(p)
      if (!nearCorner) return [...problems, 'dented wall']
    }
  }
  return problems
}

/** How far from the corners the sides are not straight. */
const cornerZone = (p: BoxParams) => p.cornerRadius + (p.cutCorners ? p.cornerCut : 0) + p.wall + 0.1

function check(name: string, p: BoxParams, expectedVolume?: number, tolerance = 0.002): void {
  if (seen++ % parts !== part) return
  if (findErrors(p).length > 0) {
    refused++
    return
  }
  checked++
  const problems: string[] = []
  try {
    const mesh = buildBox(wasm, p)
    problems.push(...checkShape(p, mesh.positions))
    const stl = new DataView(toStl(mesh).buffer)
    const count = stl.getUint32(80, true)
    const edges = new Float64Array(count * 3)
    const reversed = new Float64Array(count * 3)
    const outerWanted = [p.width, p.length, p.height]
    const inside = innerSize(p)
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    let volume = 0
    // Number the distinct points with a small hash table; a Map of strings is far slower.
    const size = 2 ** Math.ceil(Math.log2(count * 2 + 16))
    const table = new Int32Array(size).fill(-1)
    const known = new Float32Array(count * 9)
    const bits = new Uint32Array(known.buffer)
    let distinct = 0
    const idOf = (x: number, y: number, z: number): number => {
      const at = distinct * 3
      // Adding 0 turns -0 into 0, which is the same place.
      known[at] = x + 0
      known[at + 1] = y + 0
      known[at + 2] = z + 0
      let slot = (Math.imul(bits[at], 73856093) ^ Math.imul(bits[at + 1], 19349663) ^ Math.imul(bits[at + 2], 83492791)) >>> 0
      slot = (slot ^ (slot >>> 15)) & (size - 1)
      for (; table[slot] >= 0; slot = (slot + 1) & (size - 1)) {
        const other = table[slot] * 3
        if (bits[other] === bits[at] && bits[other + 1] === bits[at + 1] && bits[other + 2] === bits[at + 2]) return table[slot]
      }
      table[slot] = distinct
      return distinct++
    }
    for (let t = 0; t < count; t++) {
      const v = [0, 1, 2].map((k) => [0, 1, 2].map((axis) => stl.getFloat32(84 + t * 50 + 12 + k * 12 + axis * 4, true)))
      const corners = v.map(([x, y, z]) => idOf(x, y, z))
      for (let k = 0; k < 3; k++) {
        const [from, to] = [corners[k], corners[(k + 1) % 3]]
        edges[t * 3 + k] = from * 2 ** 24 + to
        reversed[t * 3 + k] = to * 2 ** 24 + from
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], v[k][axis])
          max[axis] = Math.max(max[axis], v[k][axis])
        }
      }
      const [a, b, c] = v
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    }
    // In a closed mesh every edge is used equally often in each direction.
    edges.sort()
    reversed.sort()
    if (edges.some((edge, i) => edge !== reversed[i])) problems.push('open edges')
    // Without beads a handle's rim is the widest point, and its opening may cut that away.
    const mayBeSmaller = p.handles && !p.beadTop && !p.beadBottom
    outerWanted.forEach((size, axis) => {
      const difference = max[axis] - min[axis] - size
      if (difference > 0.001 || (difference < -0.001 && !(mayBeSmaller && axis < 2))) {
        problems.push(`axis ${axis}: ${max[axis] - min[axis]} instead of ${size}`)
      }
    })
    // The inside, measured on the floor: only the floor has points at its exact height.
    {
      const floor = [Infinity, -Infinity, Infinity, -Infinity]
      for (let v = 0; v < mesh.positions.length; v += 3) {
        const [x, y, z] = mesh.positions.subarray(v, v + 3)
        // A point of the outside can sit at this height too; it is further out than the inside.
        if (z !== Math.fround(p.floor) || Math.abs(x) > inside[0] / 2 + 0.5 || Math.abs(y) > inside[1] / 2 + 0.5) continue
        floor[0] = Math.min(floor[0], x)
        floor[1] = Math.max(floor[1], x)
        floor[2] = Math.min(floor[2], y)
        floor[3] = Math.max(floor[3], y)
      }
      if (Math.abs(floor[1] - floor[0] - inside[0]) > 0.001 || Math.abs(floor[3] - floor[2] - inside[1]) > 0.001) {
        problems.push(`inside ${floor[1] - floor[0]} × ${floor[3] - floor[2]} instead of ${inside}`)
      }
    }
    if (Math.abs(min[2]) > 1e-6) problems.push('not standing on z = 0')
    if (volume <= 0) problems.push('inside out')
    if (expectedVolume !== undefined && Math.abs(volume / expectedVolume - 1) > tolerance) problems.push(`volume ${volume} instead of ${expectedVolume}`)
  } catch (error) {
    problems.push(String(error))
  }
  if (problems.length > 0) {
    failed++
    console.error(`FAILED ${name}: ${problems.join('; ')}`)
  }
}

const HANDLES: Partial<BoxParams>[] = [
  {},
  { handles: true, handleSide: 'x', handleWidth: 20, handleHeight: 12, handleRadius: 6, handleDrop: 14 },
  { handles: true, handleSide: 'y', handleWidth: 40, handleHeight: 15, handleRadius: 3, handleDrop: 16 },
]
const PATTERNS: Partial<BoxParams>[] = [
  { wall: 3, reliefDepth: 4, reliefSpacing: 14, openingSize: 14, openingGap: 4 },
  { reliefDepth: 1, reliefSpacing: 5, openingSize: 6, openingGap: 1.6 },
]
const BEADS: Partial<BoxParams>[] = [
  { beadTop: false, beadBottom: false },
  { beadTop: true, beadBottom: false, beadDiameter: 4 },
  { beadTop: false, beadBottom: true, beadDiameter: 4 },
  { beadDiameter: 1 },
  { beadDiameter: 2 },
  { beadDiameter: 4, beadSlope: false },
]
const SIZES = [[120, 80, 60], [45, 40, 35], [35, 30, 15], [256, 60, 200], [256, 256, 260]]
const CORNERS = [0, 8, 200].flatMap((cornerRadius) => [{ cornerRadius }, { cornerRadius, cutCorners: true, cornerCut: 6 }, { cornerRadius, cutCorners: true, cornerCut: 15 }])
for (const [width, length, height] of SIZES)
  for (const corners of CORNERS)
    for (const beads of BEADS) {
      for (const wall of [1.6, 3, 5]) {
        const p = { ...DEFAULT_PARAMS, width, length, height, wall, ...corners, ...beads }
        check(JSON.stringify(p), p)
      }
      for (const wallType of WALL_TYPES)
        for (const handles of HANDLES)
          for (const pattern of PATTERNS) {
            // Every other one is enough: neighbours differ in only one detail.
            if (picked++ % 2 !== 0) continue
            const p = { ...DEFAULT_PARAMS, width, length, height, wallType, ...corners, ...beads, ...pattern, ...handles }
            check(JSON.stringify(p), p)
          }
    }

// Shapes whose volume is known without the generator.
const plain = { ...DEFAULT_PARAMS, beadTop: false, beadBottom: false, wall: 2, floor: 2 }
check('plain square-cornered box', { ...plain, cornerRadius: 0 }, 120 * 80 * 60 - 116 * 76 * 58)
const lost = (r: number) => (4 - Math.PI) * r * r
check('plain rounded box', { ...plain, cornerRadius: 8 }, (120 * 80 - lost(8)) * 60 - (116 * 76 - lost(6)) * 58)

const noBeads = { ...DEFAULT_PARAMS, beadTop: false, beadBottom: false, wall: 2, floor: 2 }
check('cut corners', { ...noBeads, cutCorners: true, cornerRadius: 0, cornerCut: 15 },
  (120 * 80 - 2 * 15 ** 2) * 60 - (116 * 76 - 2 * (15 - 2 * (2 - Math.SQRT2)) ** 2) * 58)
check('circle', { ...noBeads, cornerRadius: 40, width: 80, length: 80 }, Math.PI * (40 ** 2 * 60 - 38 ** 2 * 58))
// Openings take away their area times the wall; ribs add half their depth all around.
const base = 120 * 80 * 60 - 116 * 76 * 58
const perforated = { ...noBeads, cornerRadius: 0, openingSize: 10, openingGap: 2.4 }
const honeycomb = { ...perforated, wallType: 'honeycomb' } as const
const holes = (p: BoxParams) => countOpenings(openings(p, outlineSpec(p), 60, 0))
check('honeycomb', honeycomb, base - holes(honeycomb) * 50 * Math.sqrt(3) * 2)
const slots = { ...perforated, wallType: 'slots' } as const
// One row of slots from 3 mm above the floor to 3 mm under the edge, with 45° tips.
check('slots', slots, base - holes(slots) * (10 * 52 - 50) * 2)
// Mean and mean square of each relief's height over one repeat.
const reliefs = {
  ribs: [0.5, 0.4 + 0.2 / 3],
  waves: [0.5, 0.375],
  scallops: [2 / Math.PI, 0.5],
  flutes: [1 - 2 / Math.PI, 1.5 - 4 / Math.PI],
  zigzag: [0.5, 1 / 3],
} as const
for (const wallType of Object.keys(reliefs) as (keyof typeof reliefs)[]) {
  const [mean, square] = reliefs[wallType]
  const r = 39
  check(wallType, { ...noBeads, cornerRadius: 40, width: 80, length: 80, wallType, reliefDepth: 1, reliefSpacing: 6 },
    Math.PI * (r ** 2 * 60 - (r - 2) ** 2 * 58) + Math.PI * (2 * r * mean + square) * 60, 0.003)
}

// Relief must stay outside: up to the middle of the top bead no point may lie within the wall or dent the inside.
for (const wallType of Object.keys(reliefs) as (keyof typeof reliefs)[]) {
  for (const beadDiameter of [1, 2, 4]) {
    const p: BoxParams = { ...DEFAULT_PARAMS, cornerRadius: 0, wallType, beadDiameter }
    const { halfWidth, halfLength } = outlineSpec(p)
    const { positions } = buildBox(wasm, p)
    let bad = 0
    for (let v = 0; v < positions.length; v += 3) {
      const [x, y, z] = positions.subarray(v, v + 3)
      if (z < p.floor + 0.01 || z > p.height - beadDiameter / 2 + 0.001) continue
      const out = Math.max(Math.abs(x) - halfWidth, Math.abs(y) - halfLength)
      if (out > -p.wall + 0.01 && out < -0.01) bad++
    }
    if (bad > 0) {
      failed++
      console.error(`FAILED ${wallType} with a ${beadDiameter} mm bead: ${bad} points inside the wall`)
    }
  }
}

// A handle takes away its opening and adds a rim, on both sides; it must also open the wall.
const handled = { ...noBeads, cornerRadius: 0, handles: true, handleSide: 'y', handleWidth: 50, handleHeight: 20, handleRadius: 5 } as const
{
  const r = 1
  // Cross-section of the rim outside the wall face plus the rounded edge, for a 2 mm bead on a 2 mm wall.
  const opening = (grow: number) => (50 + 2 * grow) * (20 + 2 * grow) - lost(5 + grow)
  const round = (from: number, to: number, height: (x: number) => number) => {
    let sum = 0
    for (let i = 0; i < 2000; i++) sum += (opening(from + ((to - from) * (i + 1)) / 2000) - opening(from + ((to - from) * i) / 2000)) * height(from + ((to - from) * (i + 0.5)) / 2000)
    return sum
  }
  const end = r + r * Math.SQRT2
  const inWall = round(0, r, (x) => 1 + Math.sqrt(r * r - (r - x) ** 2))
  const above = round(0, end, (x) => (x < r + r * Math.SQRT1_2 ? Math.sqrt(r * r - (x - r) ** 2) : end - x))
  // The outside grows by the rim's 1 mm on each of these two sides, so the walls move in.
  const walls = 120 * 78 * 60 - 116 * 74 * 58
  check('handles', handled, walls + 2 * (above + inWall - opening(r) * 2), 0.001)
}

// Saved parameters come back unchanged, and other files are refused.
const custom: BoxParams = { ...DEFAULT_PARAMS, width: 99.5, wallType: 'flutes', cutCorners: true, handles: true }
if (JSON.stringify(fromJson(toJson(custom))) !== JSON.stringify(custom)) {
  failed++
  console.error('FAILED saved parameters change when opened')
}
for (const text of ['', 'null', '[]', '{}', '{"app":"other","version":1,"params":{}}', '{"app":"custom-box","version":99,"params":{}}']) {
  try {
    fromJson(text)
    failed++
    console.error(`FAILED a wrong file was opened: ${text}`)
  } catch {
    // Refused, as it should be.
  }
}

console.log(`${checked} boxes checked, ${failed} failed, ${refused} impossible combinations refused`)
process.exitCode = failed > 0 ? 1 : 0
