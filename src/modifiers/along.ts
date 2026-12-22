import { rectOf } from '../types'
import type { Modifier, ModifierContext, Point } from '../types'

export interface AlongOptions {
  /**
   * The way to go. An SVG shape that is on the page keeps the centre of the element on its line. Path data, as
   * in `d`, and a function from 0 to 1 are positions, as `getPosition()` returns them.
   */
  path: string | SVGGeometryElement | ((progress: number) => Point)
  /** How far along it is, from 0 to 1. Called when that changes. */
  onProgress?: (progress: number) => void
}

export interface Along extends Modifier {
  /** Put an element at a place on the way. */
  place(
    target: { element: HTMLElement; getPosition(): Point; setPosition(x: number, y: number): void },
    at: number,
  ): void
}

const STEPS = 240

function pointsOf(path: AlongOptions['path'], box: () => DOMRect, from: Point, scale: Point): Point[] {
  const read = (at: (share: number) => Point) => Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS))
  if (typeof path === 'function') return read(path)
  if (typeof path === 'string') {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    shape.setAttribute('d', path)
    const length = shape.getTotalLength()
    return read((share) => shape.getPointAtLength(share * length))
  }
  const toScreen = path.getScreenCTM()!
  const { left, top, width, height } = box()
  const length = path.getTotalLength()
  return read((share) => {
    const p = path.getPointAtLength(share * length).matrixTransform(toScreen)
    return {
      x: from.x + (p.x - left - width / 2) / scale.x,
      y: from.y + (p.y - top - height / 2) / scale.y,
    }
  })
}

const gap = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

/**
 * Keep the element on a line: a curve, a ring, the track of a slider. It follows the line and does not jump
 * where that comes close to itself.
 */
export function along({ path, onProgress }: AlongOptions): Along {
  let points: Point[] = []
  let closed = false
  let at = 0
  let told = -1
  let started = 0

  const tell = (progress: number) => {
    if (progress === told) return
    told = progress
    onProgress?.(progress)
  }
  const nearest = (to: Point, from: number, until: number) => {
    let best = at
    let least = Infinity
    for (let i = from; i <= until; i++) {
      const j = closed ? (i + STEPS) % STEPS : i
      const p = points[j]
      if (!p) continue
      const far = gap(p, to)
      if (far < least) [least, best] = [far, j]
    }
    return best
  }
  /** The nearest place on the piece that begins at a point. */
  const onPiece = (i: number, to: Point): { point: Point; progress: number } | undefined => {
    const a = points[i]
    const b = points[i + 1]
    if (!a || !b) return
    const [x, y] = [b.x - a.x, b.y - a.y]
    const share = Math.max(0, Math.min(1, ((to.x - a.x) * x + (to.y - a.y) * y) / (x * x + y * y || 1)))
    return { point: { x: a.x + x * share, y: a.y + y * share }, progress: (i + share) / STEPS }
  }

  const start = (context: Pick<ModifierContext, 'element' | 'rect' | 'startPosition' | 'scale'>) => {
    const { startPosition, scale } = context
    points = pointsOf(path, () => rectOf(context), startPosition, scale ?? { x: 1, y: 1 })
    closed = gap(points[0], points[STEPS]) < 1
    at = nearest(startPosition, 0, STEPS)
  }

  return {
    name: 'along',
    onStart(context) {
      start(context)
      started = told
    },
    modify({ position }) {
      if (!points.length) return
      // Step by step from where it was. Looking a little ahead gets it over small bumps.
      const reach = STEPS / 12
      for (let next = -1; next !== at;) {
        next = at
        at = nearest(position, at - reach, at + reach)
      }
      const before = onPiece(at ? at - 1 : closed ? STEPS - 1 : -1, position)
      const after = onPiece(at, position)
      const best = !after || (before && gap(before.point, position) < gap(after.point, position)) ? before! : after
      Object.assign(position, best.point)
      tell(best.progress)
    },
    onEnd({ reverted }) {
      if (reverted && started >= 0) tell(started)
    },
    place(target, progress) {
      start({ element: target.element, startPosition: target.getPosition() })
      const i = Math.max(0, Math.min(STEPS, progress * STEPS))
      const [a, b] = [points[Math.floor(i)], points[Math.ceil(i)]]
      const share = i % 1
      target.setPosition(a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share)
      tell(progress)
    },
  }
}
