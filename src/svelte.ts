// Svelte adapter: actions, which update in place when their options change.
//
//   <div use:draggable={{ axis, onDragEnd }}></div>
//
// Or as an attachment, in Svelte 5.32 and later:
//
//   import { fromAction } from 'svelte/attachments'
//   <div {@attach fromAction(draggable, () => ({ axis, onDragEnd }))}></div>

import * as binders from './creators'
import type { Binding } from './binding'

export interface ActionResult<O> {
  update(options?: O): void
  destroy(): void
}

function action<T, O extends object>(create: (el: HTMLElement, options: O) => Binding<T, O>) {
  return (el: HTMLElement, options?: O): ActionResult<O> => {
    const binding = create(el, options ?? ({} as O))
    return { update: (next) => binding.update(next ?? ({} as O)), destroy: binding.destroy }
  }
}

export const pointrix = /* @__PURE__ */ action(binders.pointrix)
export const draggable = /* @__PURE__ */ action(binders.draggable)
export const resizable = /* @__PURE__ */ action(binders.resizable)
export const gesturable = /* @__PURE__ */ action(binders.gesturable)
export const dropzone = /* @__PURE__ */ action(binders.dropzone)
export const sortable = /* @__PURE__ */ action(binders.sortable)
export const rotatable = /* @__PURE__ */ action(binders.rotatable)
export const selectable = /* @__PURE__ */ action(binders.selectable)
export const viewport = /* @__PURE__ */ action(binders.viewport)
export const canvasDrag = /* @__PURE__ */ action(binders.canvasDrag)
export const group = /* @__PURE__ */ action(binders.group)
export const virtualSortable = /* @__PURE__ */ action(binders.virtualSortable)
export const nativeDrop = /* @__PURE__ */ action(binders.nativeDrop)
export const interactable = /* @__PURE__ */ action(binders.interactable)

export type {
  PointrixOptions,
  DragOptions,
  ResizeOptions,
  GestureOptions,
  DropzoneOptions,
  SortableOptions,
  InteractableOptions,
  InteractableInstance,
  InteractionEvent,
  DragEvent,
  ResizeEvent,
  GestureEvent,
  DropEvent,
  SortEvent,
  SortTransferEvent,
  RotateOptions,
  RotateEvent,
  SelectOptions,
  ViewportOptions,
  View,
  CanvasDragOptions,
  CanvasDragEvent,
  GroupOptions,
  GroupEvent,
  VirtualSortableOptions,
  VirtualSortEvent,
  NativeDropOptions,
  NativeDrop,
} from './index'
