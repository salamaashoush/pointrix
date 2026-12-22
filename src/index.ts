// Full pointrix bundle with all features

export { pointrix, Pointrix, monitor, setMaxInteractions, getActiveInteractionCount, nextPaint } from './nano'
export type { ByPointer, Monitor, Point, PointerState, InteractionEvent, PointrixOptions } from './nano'

export { draggable, Draggable } from './drag'
export type { DragOptions, DragEvent } from './drag'

export { resizable, Resizable } from './resize'
export type { Edge, ResizeOptions, ResizeEvent } from './resize'

export { gesturable, Gesturable } from './gesture'
export type { GestureOptions, GestureEvent } from './gesture'

export {
  closestCenter,
  closestCorners,
  directionBiased,
  pointerDistance,
  pointerFirst,
  dropzone,
  Dropzone,
  DropzoneManager,
} from './dropzone'
export type { Direction, DropzoneOptions, DropEvent, Overlap } from './dropzone'

export { sortable, Sortable } from './sortable'
export type { SortableOptions, SortEvent, SortStartEvent, SortTransferEvent } from './sortable'

export { overlay } from './overlay'
export type { Overlay, OverlayOptions, Preview } from './overlay'

export { lists } from './lists'
export type { Visit } from './lists'

export { rotatable, Rotatable } from './rotate'
export type { RotateEvent, RotateOptions } from './rotate'

export { viewport, Viewport } from './viewport'
export type { View, ViewportOptions } from './viewport'

export { selectable, Selectable } from './select'
export type { SelectOptions, Unit } from './select'

export { canvasDrag, CanvasDrag } from './canvas'
export type { CanvasDragEvent, CanvasDragOptions, SceneDragOptions } from './canvas'

export { scene, Scene } from './scene'
export type { Box, Camera, SceneOptions } from './scene'

export { align, distribute } from './arrange'
export type { Arranger, Bounds, Side } from './arrange'

export { group, Group } from './group'
export type { GroupEvent, GroupItem, GroupOptions } from './group'

export { virtualSortable, VirtualSortable } from './virtual'
export type { VirtualSortableOptions, VirtualSortEvent } from './virtual'

export { nativeDrag, nativeDrop, NativeDropzone } from './native'
export type { NativeDragOptions, NativeDrop, NativeDropOptions } from './native'

export { gamepad } from './gamepad'
export type { GamepadOptions } from './gamepad'

export { swipeOf } from './swipe'
export type { Swipe } from './swipe'

export type { Momentum } from './coast'
export type { KeyAction, Keys } from './dom'

export type { Modifier, ModifierContext, ActiveEdges, Placed, Rect } from './types'
export { applyModifiers, prefersReducedMotion } from './types'

export * from './modifiers/index'

export { setMessages, getMessages, announce } from './aria'
export type { AriaMessages } from './aria'

import { find, listen } from './dom'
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
  const binding = binders.interactable(find(element), options)
  return Object.assign(binding.instance, { update: binding.update, destroy: binding.destroy })
}

/**
 * Every element that matches a selector, those added later included. An
 * element that leaves the page is let go.
 */
export function interactAll(selector: string, options: InteractableOptions = {}, root: ParentNode = document) {
  const found = new Map<HTMLElement, Interactable>()
  const add = (el: HTMLElement) => found.has(el) || found.set(el, interactable(el, options))
  const scan = () => {
    for (const [el, instance] of found) {
      if (el.isConnected) continue
      instance.destroy()
      found.delete(el)
    }
    for (const el of root.querySelectorAll<HTMLElement>(selector)) add(el)
  }
  scan()
  const watcher = new MutationObserver(scan)
  watcher.observe(root, { childList: true, subtree: true })
  // One that came to match by a new class is found when it is pressed.
  const presses = listen(root, { pointerdown: scan }, { capture: true })
  return {
    get instances(): Interactable[] {
      return [...found.values()]
    },
    destroy() {
      watcher.disconnect()
      presses.abort()
      for (const instance of found.values()) instance.destroy()
      found.clear()
    },
  }
}

export default interactable
