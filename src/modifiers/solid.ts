import { rectOf } from '../types'
import type { Modifier, Placed, Point } from '../types'

export interface SolidOptions {
  /** What cannot be passed: elements, or boxes on the screen. Measured at every start. */
  obstacles: () => Iterable<Placed>
  /** How far to stay away, in pixels of the screen (default 0). */
  gap?: number
  /** Ran into one. Called again only after it has been away from it. */
  onHit?: (obstacle: Placed) => void
}

/** An obstacle as the corner of the dragged box sees it: grown by the size of that box. */
interface Wall {
  element: Placed
  x: [from: number, to: number]
  y: [from: number, to: number]
}

const AXES = ['x', 'y'] as const

/**
 * Obstacles that cannot be passed. The element stops at them and slides along, and is never dragged through one,
 * however fast the pointer is.
 */
export function solid({ obstacles, gap = 0, onHit }: SolidOptions): Modifier {
  let walls: Wall[] = []
  let origin: Point = { x: 0, y: 0 }
  let at: Point = { x: 0, y: 0 }
  let touching: Placed | undefined

  /** The first wall on the way, how far that is as a share, and the side it is hit on. */
  const first = (to: Point) => {
    let found: { wall: Wall; share: number; axis: 'x' | 'y' } | undefined
    for (const wall of walls) {
      let enter = -Infinity
      let exit = Infinity
      let axis: 'x' | 'y' = 'x'
      for (const k of AXES) {
        const by = to[k] - at[k]
        const [from, until] = wall[k]
        if (!by) {
          if (at[k] <= from || at[k] >= until) exit = -Infinity
          continue
        }
        const near = ((by > 0 ? from : until) - at[k]) / by
        if (near > enter) [enter, axis] = [near, k]
        exit = Math.min(exit, ((by > 0 ? until : from) - at[k]) / by)
      }
      if (enter >= 0 && enter < 1 && enter < exit && enter < (found?.share ?? 1)) found = { wall, share: enter, axis }
    }
    return found
  }

  return {
    name: 'solid',
    onStart(context) {
      const { element } = context
      const box = rectOf(context)
      origin = { x: box.left, y: box.top }
      at = { ...origin }
      touching = undefined
      walls = []
      for (const el of obstacles()) {
        const isElement = 'nodeType' in el
        if (isElement && (el === element || element.contains(el) || (!context.rect && el.contains(element)))) continue
        const { left, top, width, height } = isElement ? el.getBoundingClientRect() : el
        const r = new DOMRect(left, top, width, height)
        const wall: Wall = {
          element: el,
          x: [r.left - box.width - gap, r.right + gap],
          y: [r.top - box.height - gap, r.bottom + gap],
        }
        // One that it is in already would hold it for good.
        if (!AXES.every((k) => at[k] > wall[k][0] + 0.5 && at[k] < wall[k][1] - 0.5)) walls.push(wall)
      }
    },
    modify({ position, startPosition, scale, edges }) {
      if (edges) return
      const s = scale ?? { x: 1, y: 1 }
      const to = {
        x: origin.x + (position.x - startPosition.x) * s.x,
        y: origin.y + (position.y - startPosition.y) * s.y,
      }
      let hit: Placed | undefined
      // Against one, along it, and into a corner.
      for (let i = 0; i < 3; i++) {
        const found = first(to)
        if (!found) break
        const { wall, share, axis } = found
        hit = wall.element
        const forward = to[axis] > at[axis]
        for (const k of AXES) at[k] += (to[k] - at[k]) * share
        at[axis] = to[axis] = wall[axis][forward ? 0 : 1]
      }
      at = to
      position.x = startPosition.x + (at.x - origin.x) / s.x
      position.y = startPosition.y + (at.y - origin.y) / s.y
      if (hit && hit !== touching) onHit?.(hit)
      touching = hit
    },
  }
}
