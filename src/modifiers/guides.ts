import { scrolledBy } from '../space'
import type { Modifier, Point } from '../types'

/** Which places of a box can align, as shares of its length. */
const ALL = [0, 0.5, 1]
const LOW = [0]
const HIGH = [1]

/** A line that the element is aligned to, in pixels of the window. */
export interface Guide {
  axis: 'x' | 'y'
  /** Where it is on that axis. */
  at: number
  /** How far it reaches on the other axis: over the element and what it is aligned to. */
  from: number
  to: number
}

export interface GuidesOptions {
  /** What to align to. Asked at every start, so it can leave out what moves along. */
  targets: () => Iterable<Element>
  /** How near, in pixels of the screen (default 6). */
  range?: number
  /** The lines to draw. Empty when there are none, and at the end. */
  onChange?: (guides: Guide[]) => void
}

/** An edge or a centre of something that stays, and the box it belongs to. */
interface Line {
  at: number
  box: DOMRect
}

/** The first line at or after a place. */
function after(lines: Line[], place: number): number {
  let from = 0
  let to = lines.length
  while (from < to) {
    const half = (from + to) >> 1
    if (lines[half].at < place) from = half + 1
    else to = half
  }
  return from
}

/** How far it is to the nearest line, or Infinity. */
function toNearest(lines: Line[], place: number): number {
  const i = after(lines, place)
  const next = i < lines.length ? lines[i].at - place : Infinity
  const last = i > 0 ? lines[i - 1].at - place : -Infinity
  return next < -last ? next : last
}

/**
 * Align edges and centres with those of other elements, while dragging or
 * resizing. Turned elements align by the box around them when they are
 * dragged, and not at all when they are resized.
 */
export function guides({ targets, range = 6, onChange }: GuidesOptions): Modifier {
  const lines: Record<'x' | 'y', Line[]> = { x: [], y: [] }
  let start: DOMRect | undefined
  let scrolled: Point = { x: 0, y: 0 }
  let shown = false

  const tell = (found: Guide[]) => {
    if (!found.length && !shown) return
    shown = !!found.length
    onChange?.(found)
  }

  /** The lines of an axis that the box is on now. */
  const collect = (axis: 'x' | 'y', at: number, length: number, from: number, to: number, own: number[]): Guide[] =>
    own.flatMap((share) => {
      const place = at + length * share
      const near: Line[] = []
      for (let i = after(lines[axis], place - 0.5); lines[axis][i]?.at <= place + 0.5; i++) near.push(lines[axis][i])
      if (!near.length) return []
      const ends = near.flatMap(({ box }) => (axis === 'x' ? [box.top, box.bottom] : [box.left, box.right]))
      return [{ axis, at: near[0].at, from: Math.min(from, ...ends), to: Math.max(to, ...ends) }]
    })

  return {
    name: 'guides',
    onStart({ element }) {
      start = element.getBoundingClientRect()
      scrolled = scrolledBy(element)
      lines.x = []
      lines.y = []
      for (const el of targets()) {
        if (el === element || element.contains(el)) continue
        const box = el.getBoundingClientRect()
        lines.x.push({ at: box.left, box }, { at: box.left + box.width / 2, box }, { at: box.right, box })
        lines.y.push({ at: box.top, box }, { at: box.top + box.height / 2, box }, { at: box.bottom, box })
      }
      // Sorted once, so that a move looks at a few of them and not at all.
      for (const axis of ['x', 'y'] as const) lines[axis].sort((a, b) => a.at - b.at)
    },
    modify({ position, startPosition, size, startSize, edges, element, scale }) {
      if (!start) return
      const sx = scale?.x ?? 1
      const sy = scale?.y ?? 1
      if (edges && Math.abs(start.width - startSize!.width * sx) > 1) return
      // Where the box would be without us, as if nothing had scrolled: the lines were read then too.
      let left = start.left + (position.x - startPosition.x) * sx
      let top = start.top + (position.y - startPosition.y) * sy
      let width = edges ? size!.width * sx : start.width
      let height = edges ? size!.height * sy : start.height
      let onX: number[] = []
      let onY: number[] = []

      for (const axis of ['x', 'y'] as const) {
        const across = axis === 'x'
        const low = across ? edges?.left : edges?.top
        const high = across ? edges?.right : edges?.bottom
        if (edges && !low && !high) continue
        const at = across ? left : top
        const length = across ? width : height
        // While resizing only the edge that is pulled can align.
        const own = edges ? (low ? LOW : HIGH) : ALL
        let by = Infinity
        for (const share of own) {
          const to = toNearest(lines[axis], at + length * share)
          if (Math.abs(to) < Math.abs(by)) by = to
        }
        if (Math.abs(by) > range) continue
        const local = by / (across ? sx : sy)
        if (!high) position[axis] += local
        if (edges) size![across ? 'width' : 'height'] += low ? -local : local
        const grown = edges ? (low ? -by : by) : 0
        if (across) {
          if (!high) left += by
          width += grown
          onX = own
        } else {
          if (!high) top += by
          height += grown
          onY = own
        }
      }
      if (!onChange) return
      const found = [
        ...collect('x', left, width, top, top + height, onX),
        ...collect('y', top, height, left, left + width, onY),
      ]
      if (found.length) {
        // Back to where all of it is on screen now.
        const now = scrolledBy(element)
        const x = (scrolled.x - now.x) * sx
        const y = (scrolled.y - now.y) * sy
        for (const g of found) {
          const [along, over] = g.axis === 'x' ? [x, y] : [y, x]
          g.at += along
          g.from += over
          g.to += over
        }
      }
      tell(found)
    },
    onEnd: () => tell([]),
  }
}
