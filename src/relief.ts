import type { BoxParams } from './model.ts'
import type { RingPoint } from './outline.ts'

/** Upright patterns on the outside of the wall. */
const RELIEFS: readonly string[] = ['ribs', 'waves', 'scallops', 'flutes', 'zigzag']
export const hasRelief = (p: BoxParams) => RELIEFS.includes(p.wallType)

const CURVE_SAMPLES = 16
/** A pattern point this close to a point of the outline (in mm) is left out. */
const MIN_SPACING = 0.001

/** Height of the relief, 0 to 1, at a position within one repeat; whole numbers are crests. */
function reliefAt(p: BoxParams, phase: number): number {
  const fromCrest = Math.abs(phase - Math.round(phase))
  if (p.wallType === 'waves') return 0.5 + 0.5 * Math.cos(2 * Math.PI * fromCrest)
  // Round bumps that meet in sharp valleys, and the reverse: hollows that meet in sharp crests.
  if (p.wallType === 'scallops') return Math.cos(Math.PI * fromCrest)
  if (p.wallType === 'flutes') return 1 - Math.sin(Math.PI * fromCrest)
  if (p.wallType === 'zigzag') return 1 - 2 * fromCrest
  return Math.min(1, Math.max(0, (0.3 - fromCrest) / 0.1))
}

export interface Sample {
  /** The segment of the outline this sample lies on, and how far along it (0 to 1). */
  segment: number
  along: number
  relief: number
}

export interface Measure {
  /** Arc length along the ring up to each point, and at the end the total. */
  lengths: number[]
  total: number
  /** Radius of the bend on each segment; infinite where it is flat. */
  radii: number[]
}

export function measure(ring: RingPoint[]): Measure {
  const lengths = [0]
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    lengths.push(lengths[i] + Math.hypot(b[0] - a[0], b[1] - a[1]))
  })
  const radii = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const turn = Math.acos(Math.min(1, a[2] * b[2] + a[3] * b[3]))
    return turn < 1e-6 ? Infinity : (lengths[i + 1] - lengths[i]) / turn
  })
  return { lengths, total: lengths[ring.length], radii }
}

/** Arc length at which the ring crosses the positive X axis. */
export function axisStart(ring: RingPoint[], lengths: number[]): number {
  const i = ring.findIndex((a, k) => {
    const b = ring[(k + 1) % ring.length]
    return a[0] > 0 && a[1] < 0 && b[1] >= 0
  })
  if (i < 0) return 0
  const [a, b] = [ring[i], ring[(i + 1) % ring.length]]
  return lengths[i] + ((lengths[i + 1] - lengths[i]) * -a[1]) / (b[1] - a[1])
}

/** Where to place points around the outline so that both its corners and the relief are followed. */
export function sampleOutline(p: BoxParams, ring: RingPoint[]): Sample[] {
  if (!hasRelief(p)) return ring.map((_, segment) => ({ segment, along: 0, relief: 0 }))
  const { lengths, total } = measure(ring)
  const start = axisStart(ring, lengths)
  // A multiple of four puts a crest on both axes: the pattern is symmetric and the size exact.
  const repeats = Math.max(4, 4 * Math.round(total / p.reliefSpacing / 4))
  const phaseOf = (s: number) => ((s - start) / total) * repeats
  const samples: Sample[] = ring.map((_, segment) => ({ segment, along: 0, relief: reliefAt(p, phaseOf(lengths[segment])) }))
  const curve = Array.from({ length: CURVE_SAMPLES }, (_, i) => i / CURVE_SAMPLES)
  const steps = p.wallType === 'ribs' ? [0, 0.2, 0.3, 0.7, 0.8] : p.wallType === 'zigzag' ? [0, 0.5] : curve
  for (let k = 0; k < repeats; k++) {
    for (const step of steps) {
      const s = (start + ((k + step) / repeats) * total) % total
      let low = 0
      let high = ring.length
      while (high - low > 1) {
        const middle = (low + high) >> 1
        if (lengths[middle] <= s) low = middle
        else high = middle
      }
      if (s - lengths[low] < MIN_SPACING || lengths[low + 1] - s < MIN_SPACING) continue
      const along = (s - lengths[low]) / (lengths[low + 1] - lengths[low])
      samples.push({ segment: low, along, relief: reliefAt(p, k + step) })
    }
  }
  return samples.sort((a, b) => a.segment - b.segment || a.along - b.along)
}

/** A point on a ring between its corners, with its outward normal. */
export function pointOn(ring: RingPoint[], segment: number, along: number): RingPoint {
  const a = ring[segment]
  if (along === 0) return a
  const b = ring[(segment + 1) % ring.length]
  const mix = (axis: 0 | 1 | 2 | 3) => a[axis] + (b[axis] - a[axis]) * along
  const size = Math.hypot(mix(2), mix(3))
  return [mix(0), mix(1), mix(2) / size, mix(3) / size]
}
