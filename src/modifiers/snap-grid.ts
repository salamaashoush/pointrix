import type { Modifier, ModifierContext } from '../types'

export interface SnapGridOptions {
  x: number
  y: number
  offset?: { x: number; y: number }
  limits?: { top?: number; left?: number; bottom?: number; right?: number }
}

export class SnapGridModifier implements Modifier {
  public name = 'snap-grid'
  private options: SnapGridOptions

  constructor(options: SnapGridOptions) {
    this.options = options
  }

  modify(context: ModifierContext): void {
    const { offset, limits } = this.options
    const { position, only } = context
    if (context.edges && context.size) {
      this.resize(context)
      return
    }
    for (const k of ['x', 'y'] as const) {
      if (only && only !== k) continue
      const from = offset?.[k] ?? 0
      let at = Math.round((position[k] - from) / this.options[k]) * this.options[k] + from
      if (limits) {
        at = Math.max(at, (k === 'x' ? limits.left : limits.top) ?? -Infinity)
        at = Math.min(at, (k === 'x' ? limits.right : limits.bottom) ?? Infinity)
      }
      position[k] = at
    }
  }

  /** The side that is pulled goes to the nearest line. Something turned has no side along the grid, so its size does. */
  private resize({ position, size, edges, anchor, ratio, turn }: ModifierContext): void {
    const turned = !!turn && Math.abs(turn.b) + Math.abs(turn.c) > 1e-6
    for (const k of ['x', 'y'] as const) {
      const [low, high] = k === 'x' ? [edges!.left, edges!.right] : [edges!.top, edges!.bottom]
      if (!low && !high) continue
      const length = k === 'x' ? 'width' : 'height'
      const step = this.options[k]
      if (turned) {
        size![length] = Math.max(step, Math.round(size![length] / step) * step)
        if (ratio) return
        continue
      }
      const from = this.options.offset?.[k] ?? 0
      const share = low ? 0 : 1
      const still = anchor?.[k] ?? 1 - share
      const at = position[k] + size![length] * share
      const grown = (Math.round((at - from) / step) * step + from - at) / (share - still)
      if (!Number.isFinite(grown) || size![length] + grown <= 0) continue
      position[k] -= still * grown
      size![length] += grown
      // The other side follows from this one.
      if (ratio) return
    }
  }
}

/** Lines at equal distances. A box that is moved goes there with its corner, and one that is resized with the side that is pulled. */
export function snapGrid(options: SnapGridOptions): SnapGridModifier {
  return new SnapGridModifier(options)
}
