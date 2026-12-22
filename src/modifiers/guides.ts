import type { Modifier, ModifierContext } from '../types'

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

interface Lines {
  x: number[]
  y: number[]
  box: DOMRect
}
const linesOf = (box: DOMRect): Lines => ({
  x: [box.left, box.left + box.width / 2, box.right],
  y: [box.top, box.top + box.height / 2, box.bottom],
  box,
})

/**
 * Align edges and centres with those of other elements, while dragging or
 * resizing. Turned elements align by the box around them when they are
 * dragged, and not at all when they are resized.
 */
export function guides({ targets, range = 6, onChange }: GuidesOptions): Modifier {
  let others: Lines[] = []
  let start: DOMRect | undefined
  let shown = false

  const tell = (found: Guide[]) => {
    if (!found.length && !shown) return
    shown = !!found.length
    onChange?.(found)
  }

  return {
    name: 'guides',
    onStart({ element }) {
      start = element.getBoundingClientRect()
      others = Array.from(targets(), (el) => el)
        .filter((el) => el !== element && !element.contains(el))
        .map((el) => linesOf(el.getBoundingClientRect()))
    },
    modify(c: ModifierContext) {
      if (!start) return
      const { position, startPosition, size, startSize, edges } = c
      const scale = c.scale ?? { x: 1, y: 1 }
      const found: Guide[] = []
      const near: Array<{ axis: 'x' | 'y'; at: number; other: DOMRect }> = []
      if (edges && Math.abs(start.width - startSize!.width * scale.x) > 1) return
      // The box as it would be without us.
      const left = start.left + (position.x - startPosition.x) * scale.x
      const top = start.top + (position.y - startPosition.y) * scale.y
      const width = edges ? size!.width * scale.x : start.width
      const height = edges ? size!.height * scale.y : start.height
      const box = { x: left, y: top, w: width, h: height }

      for (const axis of ['x', 'y'] as const) {
        const [low, high] =
          axis === 'x' ? ([edges?.left, edges?.right] as const) : ([edges?.top, edges?.bottom] as const)
        if (edges && !low && !high) continue
        const [at, length] = axis === 'x' ? [left, width] : [top, height]
        const own = edges ? [low ? at : at + length] : [at, at + length / 2, at + length]
        let best = range + 0.01
        for (const other of others)
          for (const line of other[axis])
            for (const mine of own) if (Math.abs(line - mine) < Math.abs(best)) best = line - mine
        if (Math.abs(best) > range) continue
        const by = best / scale[axis]
        const side = axis === 'x' ? 'width' : 'height'
        if (!edges) position[axis] += by
        else if (low) {
          position[axis] += by
          size![side] -= by
        } else size![side] += by
        if (!edges || low) box[axis] += best
        if (edges) box[axis === 'x' ? 'w' : 'h'] += low ? -best : best
        for (const other of others)
          for (const line of other[axis])
            if (own.some((mine) => Math.abs(line - mine - best) < 0.5)) near.push({ axis, at: line, other: other.box })
      }
      for (const { axis, at, other } of near) {
        const [a, b, c1, d] =
          axis === 'x'
            ? [box.y, box.y + box.h, other.top, other.bottom]
            : [box.x, box.x + box.w, other.left, other.right]
        const same = found.find((g) => g.axis === axis && Math.abs(g.at - at) < 0.5)
        if (same) {
          same.from = Math.min(same.from, c1)
          same.to = Math.max(same.to, d)
        } else found.push({ axis, at, from: Math.min(a, c1), to: Math.max(b, d) })
      }
      tell(found)
    },
    onEnd: () => tell([]),
  }
}
