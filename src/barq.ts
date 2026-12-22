// barq adapter. Each function returns a ref for the element:
//
//   const [axis, setAxis] = createSignal('x')
//   const drag = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
//   return <div ref={drag} />
//
// Pass a function to have signals update the options in place. The instance is
// at `drag.instance`, and goes away with the component.

import { createEffect, onCleanup } from '@barqjs/core'
import * as binders from './creators'
import { createSignalAdapter } from './signals'

const adapt = /* @__PURE__ */ createSignalAdapter({
  watch: (compute, apply) => createEffect(compute, (value) => apply(value)),
  onCleanup,
  refCleanup: true,
})

export const createPointrix = /* @__PURE__ */ adapt(binders.pointrix)
export const createDraggable = /* @__PURE__ */ adapt(binders.draggable)
export const createResizable = /* @__PURE__ */ adapt(binders.resizable)
export const createGesturable = /* @__PURE__ */ adapt(binders.gesturable)
export const createDropzone = /* @__PURE__ */ adapt(binders.dropzone)
export const createSortable = /* @__PURE__ */ adapt(binders.sortable)
/** Drag, resize and gesture on one element. Turning an option on or off adds or removes that part. */
export const createInteractable = /* @__PURE__ */ adapt(binders.interactable)

export type { Handle, Reactive } from './signals'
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
} from './index'
