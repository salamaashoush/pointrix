import type { ModifierContext, Point } from '../types'

export interface PartialBounds {
  left?: number
  top?: number
  right?: number
  bottom?: number
}

/** Something to stay inside of. A selector means the closest ancestor that matches. */
export type Region = 'parent' | 'window' | (string & {}) | HTMLElement | PartialBounds

export function regionOf(region: Region, element: HTMLElement): HTMLElement | PartialBounds | null {
  if (region === 'parent') return element.parentElement
  if (region === 'window') {
    const { clientWidth: right, clientHeight: bottom } = element.ownerDocument.documentElement
    return new DOMRect(0, 0, right, bottom)
  }
  return typeof region === 'string' ? (element.parentElement?.closest<HTMLElement>(region) ?? null) : region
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
  /** The position the element has now, if it moved since the start. */
  { x, y }: Point = context.startPosition,
): PartialBounds {
  const rect = context.element.getBoundingClientRect()
  const sx = context.scale?.x ?? 1
  const sy = context.scale?.y ?? 1
  const width = context.size?.width || rect.width / sx
  const height = context.size?.height || rect.height / sy
  return {
    left: region.left === undefined ? undefined : (region.left - rect.left) / sx + x - width * anchor.left,
    top: region.top === undefined ? undefined : (region.top - rect.top) / sy + y - height * anchor.top,
    right: region.right === undefined ? undefined : (region.right - rect.left) / sx + x - width * anchor.right,
    bottom: region.bottom === undefined ? undefined : (region.bottom - rect.top) / sy + y - height * anchor.bottom,
  }
}
