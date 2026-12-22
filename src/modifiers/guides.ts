import { scrolledBy } from '../space'
import { rectOf } from '../types'
import type { ActiveEdges, Modifier, Placed, Point } from '../types'

/** Which places of a box can align, as shares of its length. */
const ALL = [0, 0.5, 1]
const ENDS = [0, 1]
const LOW = [0]
const HIGH = [1]

/** A line that the element is aligned to, in pixels of the window. */
export interface Guide {
  axis: 'x' | 'y'
  /**
   * `'line'` runs across the axis, through edges or centres. `'gap'` lies along
   * it, and measures one of several gaps that are equal.
   */
  kind: 'line' | 'gap'
  /** For a line, where it is on the axis. For a gap, where it is on the other one. */
  at: number
  /** Where it begins and ends: on the other axis for a line, on this one for a gap. */
  from: number
  to: number
}

export interface GuidesOptions {
  /** What to align to: elements, or boxes on the screen. Asked at every start, so it can leave out what moves along. */
  targets: () => Iterable<Placed>
  /** What moves along, as with `together`. The box around all of it aligns, and not the element alone. */
  along?: () => Iterable<Placed>
  /** Also stop where the gaps to the neighbours are equal, while dragging (default false). */
  gaps?: boolean
  /**
   * The box of an element on the screen. Default: `getBoundingClientRect()`, which for something round that
   * is turned goes by its corners, where nothing is seen.
   */
  box?: (element: Element) => { left: number; top: number; width: number; height: number }
  /** Align the middles as well (default true). False is for things that only meet at their ends, such as clips. */
  centers?: boolean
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

/** The box around one and what moves with it. */
function around(own: DOMRect, others: DOMRect[]): DOMRect {
  let { left, top, right, bottom } = own
  for (const r of others) {
    left = Math.min(left, r.left)
    top = Math.min(top, r.top)
    right = Math.max(right, r.right)
    bottom = Math.max(bottom, r.bottom)
  }
  return new DOMRect(left, top, right - left, bottom - top)
}

type Span = [from: number, to: number]

/** The two nearest on each side, among those that are level with the box. The nearest comes first. */
function neighbours(boxes: DOMRect[], across: boolean, at: number, length: number, side: number, depth: number) {
  const before: Span[] = []
  const behind: Span[] = []
  const middle = at + length / 2
  for (const b of boxes) {
    const [from, to, low, high] = across ? [b.left, b.right, b.top, b.bottom] : [b.top, b.bottom, b.left, b.right]
    if (high <= side || low >= side + depth) continue
    if ((from + to) / 2 < middle) before.push([from, to])
    else behind.push([from, to])
  }
  before.sort((a, b) => b[1] - a[1])
  behind.sort((a, b) => a[0] - b[0])
  return [before, behind] as const
}

/** How far it is to a place where the gaps are equal, or Infinity. */
function toEven(
  boxes: DOMRect[],
  across: boolean,
  at: number,
  length: number,
  side: number,
  depth: number,
  range: number,
): number {
  const [[a, a2], [b, b2]] = neighbours(boxes, across, at, length, side, depth)
  const places = [
    // In the middle between two, or going on after two, or before two.
    a && b ? (a[1] + b[0] - length) / 2 : NaN,
    a && a2 && a[0] > a2[1] ? a[1] + a[0] - a2[1] : NaN,
    b && b2 && b2[0] > b[1] ? b[0] - (b2[0] - b[1]) - length : NaN,
  ]
  let best = Infinity
  for (const p of places) if (Math.abs(p - at) <= range && Math.abs(p - at) < Math.abs(best)) best = p - at
  return best
}

/** The gaps beside the box that are equal now, if there are at least two. */
function evenGaps(boxes: DOMRect[], axis: 'x' | 'y', at: number, length: number, side: number, depth: number): Guide[] {
  const [[a, a2], [b, b2]] = neighbours(boxes, axis === 'x', at, length, side, depth)
  const near: Array<Span | false | undefined> = [a && [a[1], at], b && [at + length, b[0]]]
  const far: Array<Span | false | undefined> = [a && a2 && [a2[1], a[0]], b && b2 && [b[1], b2[0]]]
  const size = (s: Span | false | undefined) => (s && s[1] > s[0] ? s[1] - s[0] : NaN)
  const found = new Set<Span>()
  const compare = (p: Span | false | undefined, q: Span | false | undefined) => {
    if (p && q && Math.abs(size(p) - size(q)) < 0.6) found.add(p).add(q)
  }
  compare(near[0], near[1])
  compare(near[0], far[0])
  compare(near[1], far[1])
  return Array.from(found, ([from, to]) => ({ axis, kind: 'gap', at: side + depth / 2, from, to }))
}

/**
 * Align edges and centres with those of other elements, while dragging or
 * resizing. Turned elements align by the box around them when they are
 * dragged, and by the corner or the side that is pulled when they are resized.
 */
export function guides({
  targets,
  along,
  gaps,
  centers = true,
  box: measure,
  range = 6,
  onChange,
}: GuidesOptions): Modifier {
  const plain = (r: { left: number; top: number; width: number; height: number }) =>
    new DOMRect(r.left, r.top, r.width, r.height)
  const boxOf = (it: Placed): DOMRect => {
    if (!('nodeType' in it)) return plain(it)
    const r = measure?.(it)
    return r ? plain(r) : it.getBoundingClientRect()
  }
  const lines: Record<'x' | 'y', Line[]> = { x: [], y: [] }
  let boxes: DOMRect[] = []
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
      return [{ axis, kind: 'line', at: near[0].at, from: Math.min(from, ...ends), to: Math.max(to, ...ends) }]
    })

  /** Back to where all of it is on screen now. */
  const shift = (found: Guide[], element: HTMLElement, sx: number, sy: number): Guide[] => {
    if (!found.length || !onChange) return found
    const now = scrolledBy(element)
    const x = (scrolled.x - now.x) * sx
    const y = (scrolled.y - now.y) * sy
    for (const g of found) {
      // A gap lies the other way round than a line.
      const [on, over] = (g.axis === 'x') === (g.kind === 'line') ? [x, y] : [y, x]
      g.at += on
      g.from += over
      g.to += over
    }
    return found
  }

  /** Resize something turned until the corner or the middle of the side that is pulled is on a line. */
  const pull = (
    size: { width: number; height: number },
    from: { width: number; height: number },
    edges: ActiveEdges,
    anchor: Point,
    ratio: number,
    { a, b, c, d }: { a: number; b: number; c: number; d: number },
    sx: number,
    sy: number,
  ): Guide[] => {
    const held = {
      x: edges.left ? 0 : edges.right ? 1 : 0.5,
      y: edges.top ? 0 : edges.bottom ? 1 : 0.5,
    }
    // Where a pixel more of width, and of height, takes it on screen while the anchor stays.
    const wide = { x: a * (held.x - anchor.x) * sx, y: b * (held.x - anchor.x) * sy }
    const high = { x: c * (held.y - anchor.y) * sx, y: d * (held.y - anchor.y) * sy }
    const [ax, ay] = [(anchor.x - 0.5) * from.width, (anchor.y - 0.5) * from.height]
    const still = {
      x: start!.left + start!.width / 2 + (a * ax + c * ay) * sx,
      y: start!.top + start!.height / 2 + (b * ax + d * ay) * sy,
    }
    const at = () => ({
      x: still.x + size.width * wide.x + size.height * high.x,
      y: still.y + size.width * wide.y + size.height * high.y,
    })
    const p = at()
    const near = (k: 'x' | 'y') => {
      const by = toNearest(lines[k], p[k])
      return Math.abs(by) <= range ? by : undefined
    }
    const by = { x: near('x'), y: near('y') }
    if (by.x === undefined && by.y === undefined) return []
    let grow = { width: 0, height: 0 }
    const det = wide.x * high.y - wide.y * high.x
    const both = (edges.left || edges.right) && (edges.top || edges.bottom) && !ratio
    if (both && Math.abs(det) > 1e-3) {
      const [x, y] = [by.x ?? 0, by.y ?? 0]
      grow = { width: (x * high.y - y * high.x) / det, height: (y * wide.x - x * wide.y) / det }
    } else {
      // It can only go one way, so it stops where that crosses the nearer line.
      const sideways = edges.left || edges.right
      const step = ratio ? { width: 1, height: 1 / ratio } : { width: sideways ? 1 : 0, height: sideways ? 0 : 1 }
      const way = {
        x: step.width * wide.x + step.height * high.x,
        y: step.width * wide.y + step.height * high.y,
      }
      const far = Math.hypot(way.x, way.y)
      let best = Infinity
      for (const k of ['x', 'y'] as const) {
        const times = (by[k] ?? Infinity) / way[k]
        // Nearly along the line, a small step to it would be a long way.
        if (Math.abs(way[k]) > far / 3 && Math.abs(times) < Math.abs(best)) best = times
      }
      if (!Number.isFinite(best)) return []
      grow = { width: step.width * best, height: step.height * best }
    }
    if (size.width + grow.width < 1 || size.height + grow.height < 1) return []
    size.width += grow.width
    size.height += grow.height
    if (!onChange) return []
    const q = at()
    return [...collect('x', q.x, 0, q.y, q.y, LOW), ...collect('y', q.y, 0, q.x, q.x, LOW)]
  }

  return {
    name: 'guides',
    onStart(context) {
      const { element, edges } = context
      const own = edges || context.rect ? rectOf(context) : boxOf(element)
      start = edges ? own : around(own, Array.from(along?.() ?? [], boxOf))
      scrolled = scrolledBy(element)
      lines.x = []
      lines.y = []
      boxes = []
      for (const el of targets()) {
        if ('nodeType' in el && (el === element || element.contains(el))) continue
        const box = boxOf(el)
        if (gaps) boxes.push(box)
        lines.x.push({ at: box.left, box }, { at: box.right, box })
        lines.y.push({ at: box.top, box }, { at: box.bottom, box })
        if (!centers) continue
        lines.x.push({ at: box.left + box.width / 2, box })
        lines.y.push({ at: box.top + box.height / 2, box })
      }
      // Sorted once, so that a move looks at a few of them and not at all.
      for (const axis of ['x', 'y'] as const) lines[axis].sort((a, b) => a.at - b.at)
    },
    modify({ position, startPosition, size, startSize, edges, anchor, ratio, turn, only, element, scale }) {
      if (!start) return
      const sx = scale?.x ?? 1
      const sy = scale?.y ?? 1
      if (edges && turn && (Math.abs(turn.b) > 1e-6 || Math.abs(turn.c) > 1e-6)) {
        tell(shift(pull(size!, startSize!, edges, anchor!, ratio ?? 0, turn, sx, sy), element, sx, sy))
        return
      }
      // Turned by something around it.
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
        // The other side follows from the first that aligned.
        if ((edges && !low && !high) || (ratio && onX.length) || (only && only !== axis)) continue
        const at = across ? left : top
        const length = across ? width : height
        // While resizing only the edge that is pulled can align.
        const own = edges ? (low ? LOW : HIGH) : centers ? ALL : ENDS
        let by = Infinity
        for (const share of own) {
          const to = toNearest(lines[axis], at + length * share)
          if (Math.abs(to) < Math.abs(by)) by = to
        }
        if (gaps && !edges && Math.abs(by) > range) {
          by = toEven(boxes, across, at, length, across ? top : left, across ? height : width, range)
        }
        if (Math.abs(by) > range) continue
        const still = anchor?.[axis] ?? +!!low
        // So much more length brings the edge there, while the anchor stays.
        const grown = edges ? by / (own[0] - still) : 0
        if (!Number.isFinite(grown)) continue
        const moved = edges ? -still * grown : by
        position[axis] += moved / (across ? sx : sy)
        if (edges) size![across ? 'width' : 'height'] += grown / (across ? sx : sy)
        if (across) {
          left += moved
          width += grown
          onX = own
        } else {
          top += moved
          height += grown
          onY = own
        }
      }
      if (!onChange) return
      const found = [
        ...collect('x', left, width, top, top + height, onX),
        ...collect('y', top, height, left, left + width, onY),
        ...(gaps && !edges
          ? [...evenGaps(boxes, 'x', left, width, top, height), ...evenGaps(boxes, 'y', top, height, left, width)]
          : []),
      ]
      tell(shift(found, element, sx, sy))
    },
    onSkip: () => tell([]),
    onEnd: () => tell([]),
  }
}
