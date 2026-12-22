// Canonical type definitions for pointrix

import type { InteractionEvent } from './nano'

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface ActiveEdges {
  top: boolean
  right: boolean
  bottom: boolean
  left: boolean
}

// Modifier system types.
//
// Modifiers mutate the shared ModifierContext in place. There is no result
// object — `context.position`, `context.velocity`, and `context.size` hold
// the authoritative state both going into and coming out of each modifier.
// This removes the per-frame allocation tax the old `{ position: {x,y}, ... }`
// return pattern imposed (about 2 objects per modifier per frame).
//
// Authors writing custom modifiers just mutate context in place:
//
//   modify(ctx) {
//     ctx.position.x = Math.round(ctx.position.x / 20) * 20
//     ctx.position.y = Math.round(ctx.position.y / 20) * 20
//   }
//
export interface ModifierContext {
  position: Point
  velocity: Point
  element: HTMLElement
  /** The box of what is moved on the screen, when that is drawn and not `element` itself. */
  rect?: () => DOMRect
  startPosition: Point
  delta: Point
  edges?: ActiveEdges
  size?: { width: number; height: number }
  startSize?: { width: number; height: number }
  /** While resizing, the place that stays where it is, as shares of the size. */
  anchor?: Point
  /** While resizing, the width divided by the height, if that is to stay. 0 if not. */
  ratio?: number
  /** While resizing something turned, how its own directions lie: `a` and `b` of its width, `c` and `d` of its height. */
  turn?: { a: number; b: number; c: number; d: number }
  /** Set by `straight`: the only axis it moves on, so snapping leaves the other one alone. */
  only?: 'x' | 'y'
  /** Pointer position in the viewport. Null when keys drive the interaction. */
  pointer?: Point | null
  /** How many screen pixels one local pixel covers, when an ancestor is scaled. */
  scale?: Point
  /** Call after scrolling, so the element follows in the same frame. */
  onScroll?: () => void
  /** Run all modifiers again in the next frame, though the pointer rests. Not there while resizing. */
  again?: () => void
  /** What is going on, such as which keys are down. */
  event?: InteractionEvent
  /** In `onEnd`: the element goes back to where it started. */
  reverted?: boolean
}

/** The box on the screen of whatever a modifier moves. */
export const rectOf = ({ rect, element }: Pick<ModifierContext, 'rect' | 'element'>): DOMRect =>
  rect?.() ?? element.getBoundingClientRect()

/** An element, or where something is on the screen. */
export type Placed = Element | { left: number; top: number; width: number; height: number }

export interface Modifier {
  name: string
  onStart?(context: ModifierContext): void
  /** Mutate context in place. Return value is ignored. */
  modify(context: ModifierContext): void
  /** It is not run for now, by `when`. The place to take back what it shows. */
  onSkip?(): void
  /** Mutate context in place at the end of an interaction. Return value is ignored. */
  onEnd?(context: ModifierContext): void
}

let reduced: MediaQueryList | undefined

/**
 * True if the user asked for less motion in their system settings. Animations
 * should then be skipped (WCAG 2.3.3). False where there is no browser.
 */
export function prefersReducedMotion(): boolean {
  if (typeof matchMedia !== 'function') return false
  reduced ??= matchMedia('(prefers-reduced-motion: reduce)')
  return reduced.matches
}

/** Run modifiers against `context`, which each mutates in place. Returns the same context. */
export function applyModifiers(modifiers: Modifier[], context: ModifierContext): ModifierContext {
  context.only = undefined
  for (const modifier of modifiers) modifier.modify(context)
  return context
}

/** Run one optional hook of every modifier. */
export function runModifiers(
  modifiers: Modifier[] | undefined,
  hook: 'onStart' | 'onEnd',
  context: ModifierContext,
): void {
  for (const modifier of modifiers ?? []) modifier[hook]?.(context)
}
