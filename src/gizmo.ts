import { Vector3, type Quaternion } from 'three'

const SIZE = 104
/** Distance of the balls from the middle, and their radius. */
const REACH = 38
const BALL = 11

const AXES = [
  { name: 'x', label: 'X', meaning: 'width' },
  { name: 'y', label: 'Y', meaning: 'length' },
  { name: 'z', label: 'Z', meaning: 'height' },
] as const

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  return element
}

/**
 * The axes as seen by the camera, as in Blender. A click on a ball asks for the view from there.
 * Returns the function that turns the axes along with the camera.
 */
export function createGizmo(root: HTMLElement, lookFrom: (direction: Vector3) => void): (camera: Quaternion) => void {
  const picture = svg('svg', { viewBox: `${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`, width: SIZE, height: SIZE })
  picture.id = 'gizmo'
  const arms = AXES.flatMap(({ name, label, meaning }, axis) =>
    [1, -1].map((sign) => {
      const direction = new Vector3().setComponent(axis, sign)
      const group = svg('g', { class: `axis-${name}${sign < 0 ? ' negative' : ''}` })
      const line = svg('line', { x1: 0, y1: 0 })
      const ball = svg('circle', { r: sign > 0 ? BALL : BALL - 2 })
      const text = svg('text', { 'text-anchor': 'middle', dy: '0.35em' })
      text.textContent = sign > 0 ? label : `−${label}`
      const title = svg('title', {})
      title.textContent = `${label}: ${meaning}. Click to look from this side.`
      group.append(title, ...(sign > 0 ? [line] : []), ball, text)
      group.addEventListener('click', () => lookFrom(direction))
      return { direction, group, line, ball, text }
    }),
  )
  root.append(picture)

  return (camera) => {
    const inverse = camera.clone().invert()
    const seen = arms.map((arm) => ({ ...arm, at: arm.direction.clone().applyQuaternion(inverse) }))
    // The arm pointing most towards the viewer is drawn last, on top.
    seen.sort((a, b) => a.at.z - b.at.z)
    for (const { line, ball, text, at } of seen) {
      const [x, y] = [(at.x * REACH).toFixed(2), (-at.y * REACH).toFixed(2)]
      line.setAttribute('x2', x)
      line.setAttribute('y2', y)
      ball.setAttribute('cx', x)
      ball.setAttribute('cy', y)
      text.setAttribute('x', x)
      text.setAttribute('y', y)
    }
    const order = seen.map(({ group }) => group)
    // Moving elements around needlessly would get in the way of clicks.
    if (order.some((group, i) => picture.children[i] !== group)) picture.replaceChildren(...order)
  }
}
