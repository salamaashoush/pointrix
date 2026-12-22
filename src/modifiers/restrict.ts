import type { Modifier, ModifierContext } from '../types'
import { readPlacement } from '../space'
import type { Placement } from '../space'
import { regionOf, toPositionBounds } from './bounds'
import type { PartialBounds, Region } from './bounds'

export interface RestrictOptions {
  /**
   * The parent, the window, the closest ancestor that matches a selector, an
   * element, or positions. A function is asked again on every move.
   */
  bounds?: Region | ((context: ModifierContext) => Region | null | undefined)
  elementRect?: { left: number; top: number; right: number; bottom: number }
  endOnly?: boolean
}

export class RestrictModifier implements Modifier {
  public name = 'restrict'
  private options: RestrictOptions
  private transformBounds: PartialBounds | null = null
  private from: Placement = { x: 0, y: 0, rest: '' }

  constructor(options: RestrictOptions) {
    this.options = options
  }

  /** The page scrolls under a window, and a function can change its mind. */
  private get live(): boolean {
    const { bounds } = this.options
    return bounds === 'window' || typeof bounds === 'function'
  }

  onStart(context: ModifierContext): void {
    if (this.live) readPlacement(context.element, this.from)
    this.transformBounds = this.resolve(context)
  }

  modify(context: ModifierContext): void {
    // Lazy init: if onStart wasn't called (standalone use), resolve now.
    if (!this.transformBounds || this.live) {
      this.transformBounds = this.resolve(context)
    }
    if (this.options.endOnly) return
    this.applyRestriction(context)
  }

  onEnd(context: ModifierContext): void {
    if (!this.transformBounds || this.live) {
      this.transformBounds = this.resolve(context)
    }
    this.applyRestriction(context)
  }

  private applyRestriction(context: ModifierContext): void {
    const bounds = this.transformBounds
    if (!bounds) return

    let x = context.position.x
    let y = context.position.y

    if (bounds.left !== undefined) x = Math.max(x, bounds.left)
    if (bounds.top !== undefined) y = Math.max(y, bounds.top)
    if (bounds.right !== undefined) x = Math.min(x, bounds.right)
    if (bounds.bottom !== undefined) y = Math.min(y, bounds.bottom)

    context.position.x = x
    context.position.y = y
  }

  private resolve(context: ModifierContext): PartialBounds | null {
    const { bounds, elementRect } = this.options
    const found = typeof bounds === 'function' ? bounds(context) : bounds
    const region = found && regionOf(found, context.element)
    if (!region) return null
    // Plain numbers are positions already.
    const on = 'nodeType' in region ? region.getBoundingClientRect() : region instanceof DOMRect ? region : null
    if (!on) return region as PartialBounds
    if (!this.live) return toPositionBounds(on, context, elementRect)
    // Where the element started has scrolled or moved on since.
    const { x, y } = readPlacement(context.element, { x: 0, y: 0, rest: '' })
    const start = context.startPosition
    return toPositionBounds(on, context, elementRect, {
      x: start.x + x - this.from.x,
      y: start.y + y - this.from.y,
    })
  }
}

export function restrict(options: RestrictOptions): RestrictModifier {
  return new RestrictModifier(options)
}
