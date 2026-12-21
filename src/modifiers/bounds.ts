import type { ModifierContext } from '../types'

export interface PartialBounds {
  left?: number
  top?: number
  right?: number
  bottom?: number
}

/**
 * Turn a region of the page into the positions that keep the element inside
 * it. `anchor` says which part of the element must stay inside, as shares of
 * its size (default: all of it).
 */
export function toPositionBounds(
  region: PartialBounds,
  context: ModifierContext,
  anchor: Required<PartialBounds> = { left: 0, top: 0, right: 1, bottom: 1 },
): PartialBounds {
  const rect = context.element.getBoundingClientRect()
  const sx = context.scale?.x ?? 1
  const sy = context.scale?.y ?? 1
  const width = context.size?.width || rect.width / sx
  const height = context.size?.height || rect.height / sy
  const { x, y } = context.startPosition
  return {
    left: region.left === undefined ? undefined : (region.left - rect.left) / sx + x - width * anchor.left,
    top: region.top === undefined ? undefined : (region.top - rect.top) / sy + y - height * anchor.top,
    right: region.right === undefined ? undefined : (region.right - rect.left) / sx + x - width * anchor.right,
    bottom: region.bottom === undefined ? undefined : (region.bottom - rect.top) / sy + y - height * anchor.bottom,
  }
}
