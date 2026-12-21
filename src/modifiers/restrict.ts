import type { Modifier, ModifierContext } from '../types'
import { toPositionBounds } from './bounds'
import type { PartialBounds } from './bounds'

export interface RestrictOptions {
  bounds?: 'parent' | HTMLElement | { left?: number; top?: number; right?: number; bottom?: number }
  elementRect?: { left: number; top: number; right: number; bottom: number }
  endOnly?: boolean
}

export class RestrictModifier implements Modifier {
  public name = 'restrict'
  private options: RestrictOptions
  private transformBounds: PartialBounds | null = null

  constructor(options: RestrictOptions) {
    this.options = options
  }

  onStart(context: ModifierContext): void {
    this.transformBounds = this.resolve(context)
  }

  modify(context: ModifierContext): void {
    // Lazy init: if onStart wasn't called (standalone use), resolve now.
    if (!this.transformBounds) {
      this.transformBounds = this.resolve(context)
    }
    if (this.options.endOnly) return
    this.applyRestriction(context)
  }

  onEnd(context: ModifierContext): void {
    if (!this.transformBounds) {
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
    if (!bounds) return null
    const el = bounds === 'parent' ? context.element.parentElement : bounds
    if (!el) return null
    // Plain numbers are positions already.
    if (!('nodeType' in el)) return el
    return toPositionBounds(el.getBoundingClientRect(), context, elementRect)
  }
}

export function restrict(options: RestrictOptions): RestrictModifier {
  return new RestrictModifier(options)
}
