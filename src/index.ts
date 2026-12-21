// Full pointrix bundle with all features

export { pointrix, Pointrix, setMaxInteractions, getActiveInteractionCount } from './nano'
export type { Point, PointerState, InteractionEvent, PointrixOptions } from './nano'

export { draggable, Draggable } from './drag'
export type { DragOptions, DragEvent } from './drag'

export { resizable, Resizable } from './resize'
export type { ResizeOptions, ResizeEvent } from './resize'

export { gesturable, Gesturable } from './gesture'
export type { GestureOptions, GestureEvent } from './gesture'

export { dropzone, Dropzone, DropzoneManager } from './dropzone'
export type { DropzoneOptions, DropEvent } from './dropzone'

export { sortable, Sortable } from './sortable'
export type { SortableOptions, SortEvent, SortTransferEvent } from './sortable'

export type { Modifier, ModifierContext, ActiveEdges, Rect } from './types'
export { applyModifiers, prefersReducedMotion } from './types'

export * from './modifiers/index'

export { setMessages, getMessages, announce } from './aria'
export type { AriaMessages } from './aria'

import * as binders from './creators'
import type { InteractableInstance, InteractableOptions } from './binding'
export type { InteractableInstance, InteractableOptions } from './binding'

export interface Interactable extends InteractableInstance {
  /** Change options, or add and remove whole interactions. */
  update(options: InteractableOptions): void
  destroy(): void
}

/** Drag, resize and gesture on one element. */
export function interactable(element: HTMLElement | string, options: InteractableOptions = {}): Interactable {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element
  if (!el) throw new Error(`Element not found: ${element}`)
  const binding = binders.interactable(el, options)
  return Object.assign(binding.instance, { update: binding.update, destroy: binding.destroy })
}

export function interactAll(selector: string, options: InteractableOptions = {}) {
  const instances = Array.from(document.querySelectorAll<HTMLElement>(selector), (el) => interactable(el, options))
  return {
    instances,
    destroy() {
      for (const instance of instances) instance.destroy()
    },
  }
}

export default interactable
