// Lining up and spreading out several things at once. Only numbers, for elements and drawn things alike.

import type { Point } from './types'

/** The box around a thing, whichever way that is turned. */
export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

/** Says for each box how far it has to move. `Group.arrange()` takes one, and so does your own code. */
export type Arranger = (boxes: Bounds[]) => Point[]

export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

const SIDES: Record<Side, [axis: 'x' | 'y', share: number]> = {
  left: ['x', 0],
  center: ['x', 0.5],
  right: ['x', 1],
  top: ['y', 0],
  middle: ['y', 0.5],
  bottom: ['y', 1],
}
const LENGTH = { x: 'width', y: 'height' } as const

const along = (axis: 'x' | 'y', by: number): Point => (axis === 'x' ? { x: by, y: 0 } : { x: 0, y: by })

/** The box around all of them. */
export function around(boxes: Bounds[]): Bounds {
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}

/** Line up one side or the middle of all. @param to a box to line up with, such as a page. Default: the one around them. */
export function align(side: Side, to?: Bounds): Arranger {
  const [axis, share] = SIDES[side]
  const length = LENGTH[axis]
  return (boxes) => {
    if (!boxes.length) return []
    const all = to ?? around(boxes)
    const line = all[axis] + all[length] * share
    return boxes.map((b) => along(axis, line - b[axis] - b[length] * share))
  }
}

/**
 * Make the gaps between all equal, in the order they are in. The first and the last stay. With a `gap` only the
 * first does, and the others follow at that distance.
 */
export function distribute(axis: 'x' | 'y', { gap }: { gap?: number } = {}): Arranger {
  const length = LENGTH[axis]
  return (boxes) => {
    const moves = boxes.map(() => ({ x: 0, y: 0 }))
    if (boxes.length < (gap === undefined ? 3 : 2)) return moves
    // By their middles, as one can be inside another.
    const order = boxes
      .map((_, i) => i)
      .sort((i, j) => boxes[i][axis] + boxes[i][length] / 2 - boxes[j][axis] - boxes[j][length] / 2)
    const first = boxes[order[0]]
    const last = boxes[order.at(-1)!]
    const filled = order.reduce((sum, i) => sum + boxes[i][length], 0)
    const space = gap ?? (last[axis] + last[length] - first[axis] - filled) / (boxes.length - 1)
    let at = first[axis]
    for (const i of order) {
      moves[i] = along(axis, at - boxes[i][axis])
      at += boxes[i][length] + space
    }
    return moves
  }
}
