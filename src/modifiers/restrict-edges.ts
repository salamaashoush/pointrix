import type { Modifier, ModifierContext } from '../types'
import { regionOf, toPositionBounds } from './bounds'
import type { PartialBounds, Region } from './bounds'

export interface RestrictEdgesOptions {
  /** Restriction bounds for each edge — edges can't go beyond these values */
  outer?: Region
  /** Edges must stay within these values (can't pass toward center) */
  inner?: Region
}

export class RestrictEdgesModifier implements Modifier {
  public name = 'restrictEdges'
  private options: RestrictEdgesOptions
  private outer: PartialBounds | undefined
  private inner: PartialBounds | undefined

  constructor(options: RestrictEdgesOptions) {
    this.options = options
  }

  onStart(context: ModifierContext): void {
    const resolve = (region: Region | undefined) => {
      const found = region && regionOf(region, context.element)
      if (!found) return undefined
      const on = 'nodeType' in found ? found.getBoundingClientRect() : found
      // Plain numbers are positions already.
      if (!(on instanceof DOMRect)) return on
      return toPositionBounds(on, context, { left: 0, top: 0, right: 0, bottom: 0 })
    }
    this.outer = resolve(this.options.outer)
    this.inner = resolve(this.options.inner)
  }

  modify(context: ModifierContext): void {
    // Used on its own, without a start.
    if (!this.outer && !this.inner) this.onStart(context)
    const pos = context.position
    const size = context.size
    const edges = context.edges
    const { outer, inner } = this

    if (edges && size) {
      // Calculate current edge positions from position + size
      // position is the top-left corner
      let left = pos.x
      let top = pos.y
      let right = pos.x + size.width
      let bottom = pos.y + size.height

      // Apply outer restrictions (edges can't go beyond outer bounds)
      if (outer) {
        if (edges.left && outer.left !== undefined) {
          left = Math.max(left, outer.left)
        }
        if (edges.top && outer.top !== undefined) {
          top = Math.max(top, outer.top)
        }
        if (edges.right && outer.right !== undefined) {
          right = Math.min(right, outer.right)
        }
        if (edges.bottom && outer.bottom !== undefined) {
          bottom = Math.min(bottom, outer.bottom)
        }
      }

      // Apply inner restrictions (edges can't pass toward center beyond inner bounds)
      if (inner) {
        if (edges.left && inner.left !== undefined) {
          left = Math.min(left, inner.left)
        }
        if (edges.top && inner.top !== undefined) {
          top = Math.min(top, inner.top)
        }
        if (edges.right && inner.right !== undefined) {
          right = Math.max(right, inner.right)
        }
        if (edges.bottom && inner.bottom !== undefined) {
          bottom = Math.max(bottom, inner.bottom)
        }
      }

      // Update position and size based on which edges moved
      if (edges.left) {
        pos.x = left
        size.width = right - left
      }
      if (edges.top) {
        pos.y = top
        size.height = bottom - top
      }
      if (edges.right) {
        size.width = right - pos.x
      }
      if (edges.bottom) {
        size.height = bottom - pos.y
      }
    }
  }
}

export function restrictEdges(options: RestrictEdgesOptions): RestrictEdgesModifier {
  return new RestrictEdgesModifier(options)
}
