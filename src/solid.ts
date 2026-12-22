// Solid adapter, for Solid 1 and 2. Each function returns a ref for the element:
//
//   const [axis, setAxis] = createSignal('x')
//   const drag = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
//   return <div ref={drag} />
//
// Pass a function to have signals update the options in place. The instance is
// at `drag.instance`, and goes away with the component.

import * as Solid from 'solid-js'
import * as binders from './creators'
import { createSignalAdapter, createStateAdapter } from './signals'

const adapt = /* @__PURE__ */ createSignalAdapter({
  onCleanup: Solid.onCleanup,
  refCleanup: !('onSettled' in Solid),
  watch(compute, apply) {
    const effect = Solid.createEffect as unknown as (compute: () => unknown, apply?: (value: never) => void) => void
    // Solid 2 splits an effect in two. In Solid 1 one function does both, and takes no second.
    if ('onSettled' in Solid) effect(compute, (value) => apply(value))
    else effect(() => apply(compute()))
  },
})

export const createPointrix = /* @__PURE__ */ adapt(binders.pointrix)
export const createDraggable = /* @__PURE__ */ adapt(binders.draggable)
export const createResizable = /* @__PURE__ */ adapt(binders.resizable)
export const createGesturable = /* @__PURE__ */ adapt(binders.gesturable)
export const createDropzone = /* @__PURE__ */ adapt(binders.dropzone)
export const createSortable = /* @__PURE__ */ adapt(binders.sortable)
export const createRotatable = /* @__PURE__ */ adapt(binders.rotatable)
export const createSelectable = /* @__PURE__ */ adapt(binders.selectable)
export const createViewport = /* @__PURE__ */ adapt(binders.viewport)
export const createCanvasDrag = /* @__PURE__ */ adapt(binders.canvasDrag)
export const createGroup = /* @__PURE__ */ adapt(binders.group)
export const createVirtualSortable = /* @__PURE__ */ adapt(binders.virtualSortable)
export const createNativeDrop = /* @__PURE__ */ adapt(binders.nativeDrop)
/** Drag, resize and gesture on one element. Turning an option on or off adds or removes that part. */
export const createInteractable = /* @__PURE__ */ adapt(binders.interactable)

/** The state of an instance as a signal: `createInstanceState(drag, (d) => d.interacting)`. */
export const createInstanceState = /* @__PURE__ */ createStateAdapter(Solid.createSignal as never, Solid.onCleanup)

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
