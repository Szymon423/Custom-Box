import { hasOpenings } from './openings.ts'
import { hasRelief } from './relief.ts'
import { LIMITS, type BoxParams } from './model.ts'
import type { Store } from './store.ts'

type KeysOf<T> = { [K in keyof BoxParams]: BoxParams[K] extends T ? K : never }[keyof BoxParams]

interface NumberField {
  key: KeysOf<number>
  label: string
  /** Colours the label like this axis of the preview. */
  axis?: 'x' | 'y' | 'z'
  min: number
  /** End of the slider. A larger value can still be typed. */
  max: number
  step: number
  /** The end of the slider is a real limit, so the arrow keys stop there too. */
  hardMax?: boolean
  visible?: (p: BoxParams) => boolean
}

interface CheckField {
  key: KeysOf<boolean>
  label: string
  visible?: (p: BoxParams) => boolean
}

const hasBead = (p: BoxParams) => p.beadTop || p.beadBottom || p.handles
const hasHandles = (p: BoxParams) => p.handles

const SIZE: NumberField[] = [
  { key: 'width', label: 'Width (X)', axis: 'x', min: 10, max: 256, step: 1 },
  { key: 'length', label: 'Length (Y)', axis: 'y', min: 10, max: 256, step: 1 },
  { key: 'height', label: 'Height (Z)', axis: 'z', min: 5, max: 260, step: 1 },
]
const WALLS: NumberField[] = [
  { key: 'wall', label: 'Wall thickness', min: LIMITS.minWall, max: 6, step: 0.1 },
  { key: 'floor', label: 'Floor thickness', min: 0.4, max: 6, step: 0.1 },
]
const CORNERS: (NumberField | CheckField)[] = [
  { key: 'cornerRadius', label: 'Corner radius', min: 0, max: 60, step: 0.5 },
  { key: 'cutCorners', label: 'Cut corners at 45°' },
  { key: 'cornerCut', label: 'Corner cut', min: 1, max: 60, step: 0.5, visible: (p) => p.cutCorners },
]
const WALL_TYPE: NumberField[] = [
  { key: 'reliefDepth', label: 'Depth', min: LIMITS.minRelief, max: LIMITS.maxRelief, step: 0.1, hardMax: true, visible: hasRelief },
  { key: 'reliefSpacing', label: 'Spacing', min: LIMITS.minReliefSpacing, max: 40, step: 0.5, visible: hasRelief },
  { key: 'openingSize', label: 'Opening width', min: LIMITS.minOpening, max: 40, step: 0.5, visible: hasOpenings },
  { key: 'openingGap', label: 'Bar width', min: LIMITS.minOpeningGap, max: 12, step: 0.1, visible: hasOpenings },
]
const HANDLES: NumberField[] = [
  { key: 'handleWidth', label: 'Opening width', min: 10, max: 150, step: 1, visible: hasHandles },
  { key: 'handleHeight', label: 'Opening height', min: 8, max: 60, step: 1, visible: hasHandles },
  { key: 'handleRadius', label: 'Corner radius', min: 0, max: 30, step: 0.5, visible: hasHandles },
  { key: 'handleDrop', label: 'Distance from the top', min: 5, max: 100, step: 0.5, visible: hasHandles },
]
const BEADS: (NumberField | CheckField)[] = [
  { key: 'beadTop', label: 'Bead around the top edge' },
  { key: 'beadBottom', label: 'Bead around the bottom edge' },
  { key: 'beadDiameter', label: 'Bead diameter', min: LIMITS.minBead, max: LIMITS.maxBead, step: 0.1, hardMax: true, visible: hasBead },
  { key: 'beadSlope', label: '45° underside (no supports)', visible: hasBead },
]

const FOLDED_KEY = 'custom-box.folded'

function loadFolded(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]')
    return new Set(Array.isArray(saved) ? saved : [])
  } catch {
    return new Set()
  }
}

/** Builds the parameter panel once and keeps it in step with the store. */
export function createPanel(root: HTMLElement, store: Store): void {
  const folded = loadFolded()
  const updates: ((p: BoxParams) => void)[] = []

  /** A part of the panel that folds away; which ones are folded is remembered. */
  const section = (title: string, ...children: HTMLElement[]) => {
    const element = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = title
    const body = document.createElement('div')
    body.className = 'section-body'
    body.append(...children)
    element.append(summary, body)
    element.open = !folded.has(title)
    element.addEventListener('toggle', () => {
      if (element.open) folded.delete(title)
      else folded.add(title)
      localStorage.setItem(FOLDED_KEY, JSON.stringify([...folded]))
    })
    root.append(element)
  }

  const numberField = (field: NumberField): HTMLElement => {
    const row = document.createElement('div')
    row.className = 'number-field'
    const label = document.createElement('label')
    label.textContent = field.label
    label.htmlFor = `field-${field.key}`
    if (field.axis) label.className = `axis-label axis-${field.axis}`
    const box = document.createElement('input')
    box.type = 'number'
    box.id = label.htmlFor
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.setAttribute('aria-label', field.label)
    for (const input of [box, slider]) {
      input.min = String(field.min)
      input.step = String(field.step)
      input.addEventListener('input', () => {
        // A half-typed number is not a change yet.
        if (!Number.isFinite(input.valueAsNumber)) return
        store.commit({ ...store.params, [field.key]: input.valueAsNumber }, field.key)
      })
    }
    // Typed values may be finer than the slider's steps.
    box.step = 'any'
    slider.max = String(field.max)
    box.addEventListener('blur', () => (box.value = String(store.params[field.key])))
    // `step=any` makes the arrow keys move by 1, so step by the field's own amount instead.
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      const moved = store.params[field.key] + (event.key === 'ArrowUp' ? field.step : -field.step)
      const value = Math.min(field.hardMax ? field.max : Infinity, Math.max(field.min, Math.round(moved * 100) / 100))
      store.commit({ ...store.params, [field.key]: value }, field.key)
      box.value = String(value)
    })
    updates.push((p) => {
      // Rewriting a field while it is typed in would eat characters such as the "." of "1.".
      if (!(document.activeElement === box && box.valueAsNumber === p[field.key])) box.value = String(p[field.key])
      slider.value = String(p[field.key])
      row.hidden = field.visible?.(p) === false
    })
    row.append(label, box, slider)
    return row
  }

  const checkField = (field: CheckField): HTMLElement => {
    const label = document.createElement('label')
    label.className = 'check-field'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.id = `field-${field.key}`
    input.addEventListener('change', () => store.commit({ ...store.params, [field.key]: input.checked }))
    updates.push((p) => {
      input.checked = p[field.key]
      label.hidden = field.visible?.(p) === false
    })
    label.append(input, field.label)
    return label
  }

  /** A group of buttons of which one is active. */
  const choice = <T extends string>(
    label: string,
    options: [value: T, text: string, title: string][],
    current: (p: BoxParams) => T,
    change: (p: BoxParams, value: T) => BoxParams,
  ): HTMLElement => {
    const group = document.createElement('div')
    group.className = 'choices'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', label)
    for (const [value, text, title] of options) {
      const button = document.createElement('button')
      button.textContent = text
      button.title = title
      button.dataset.value = value
      button.addEventListener('click', () => {
        if (current(store.params) !== value) store.commit(change(store.params, value))
      })
      updates.push((p) => {
        button.classList.toggle('active', current(p) === value)
        button.setAttribute('aria-pressed', String(current(p) === value))
      })
      group.append(button)
    }
    return group
  }

  const wallTypes = choice('Wall type', [
    ['smooth', 'Smooth', 'Plain walls'],
    ['ribs', 'Ribs', 'Upright ribs outside, smooth inside'],
    ['waves', 'Waves', 'Upright waves outside, smooth inside'],
    ['scallops', 'Scallops', 'Round bumps with sharp valleys, smooth inside'],
    ['flutes', 'Flutes', 'Hollows with sharp crests, smooth inside'],
    ['zigzag', 'Zigzag', 'Straight slopes up and down, smooth inside'],
    ['honeycomb', 'Honeycomb', 'Six-sided openings: lighter, and air gets in'],
    ['slots', 'Slots', 'Upright openings'],
  ], (p) => p.wallType, (p, wallType) => ({ ...p, wallType }))

  const anyField = (field: NumberField | CheckField) => ('min' in field ? numberField(field) : checkField(field))

  section('Size', ...SIZE.map(numberField))
  section('Corners', ...CORNERS.map(anyField))
  section('Walls', ...WALLS.map(numberField))
  section('Wall type', wallTypes, ...WALL_TYPE.map(numberField))
  const handleSides = choice('Sides with handles', [
    ['x', 'Left, right', 'On the sides facing along X'],
    ['y', 'Front, back', 'On the sides facing along Y'],
  ], (p) => p.handleSide, (p, handleSide) => ({ ...p, handleSide }))
  updates.push((p) => (handleSides.hidden = !p.handles))
  section('Handles', checkField({ key: 'handles', label: 'Hand openings on two sides' }), handleSides, ...HANDLES.map(numberField))
  section('Edge finish', ...BEADS.map(anyField))

  const refresh = () => updates.forEach((update) => update(store.params))
  store.subscribe(refresh)
  refresh()
}
