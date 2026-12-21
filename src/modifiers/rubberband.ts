import type { Modifier, ModifierContext } from '../types'
import { toPositionBounds } from './bounds'
import type { PartialBounds } from './bounds'

export interface RubberbandOptions {
  bounds: { left?: number; top?: number; right?: number; bottom?: number } | 'parent'
  /** Resistance factor 0-1 (default: 0.15). Lower = more resistance. */
  resistance?: number
  /** Max overshoot in pixels (default: 100) */
  maxOvershoot?: number
}

export class RubberbandModifier implements Modifier {
  public name = 'rubberband'
  private options: RubberbandOptions
  private transformBounds: PartialBounds | null = null

  constructor(options: RubberbandOptions) {
    this.options = options
  }

  onStart(context: ModifierContext): void {
    // Convert page-space bounds to transform-space at drag start.
    // Transform-space bound = page bound - element's base position
    // Base position = element rect position - current transform
    this.transformBounds = this.resolve(context)
  }

  modify(context: ModifierContext): void {
    if (!this.transformBounds) {
      this.transformBounds = this.resolve(context)
    }
    const bounds = this.transformBounds
    if (!bounds) return

    const resistance = this.options.resistance ?? 0.15
    const maxOvershoot = this.options.maxOvershoot ?? 100
    const pos = context.position

    if (bounds.left !== undefined && pos.x < bounds.left) {
      const overshoot = (pos.x - bounds.left) * resistance
      pos.x = bounds.left + Math.max(overshoot, -maxOvershoot)
    }
    if (bounds.right !== undefined && pos.x > bounds.right) {
      const overshoot = (pos.x - bounds.right) * resistance
      pos.x = bounds.right + Math.min(overshoot, maxOvershoot)
    }
    if (bounds.top !== undefined && pos.y < bounds.top) {
      const overshoot = (pos.y - bounds.top) * resistance
      pos.y = bounds.top + Math.max(overshoot, -maxOvershoot)
    }
    if (bounds.bottom !== undefined && pos.y > bounds.bottom) {
      const overshoot = (pos.y - bounds.bottom) * resistance
      pos.y = bounds.bottom + Math.min(overshoot, maxOvershoot)
    }
  }

  onEnd(context: ModifierContext): void {
    if (!this.transformBounds) {
      this.transformBounds = this.resolve(context)
    }
    const bounds = this.transformBounds
    if (!bounds) return

    const pos = context.position
    if (bounds.left !== undefined) pos.x = Math.max(pos.x, bounds.left)
    if (bounds.right !== undefined) pos.x = Math.min(pos.x, bounds.right)
    if (bounds.top !== undefined) pos.y = Math.max(pos.y, bounds.top)
    if (bounds.bottom !== undefined) pos.y = Math.min(pos.y, bounds.bottom)
  }

  private resolve(context: ModifierContext): PartialBounds | null {
    const { bounds } = this.options
    const region = bounds === 'parent' ? context.element.parentElement?.getBoundingClientRect() : bounds
    return region ? toPositionBounds(region, context) : null
  }
}

export function rubberband(options: RubberbandOptions): RubberbandModifier {
  return new RubberbandModifier(options)
}
