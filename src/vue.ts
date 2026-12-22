// Vue 3 adapter: composables, directives and a plugin.
//
//   const { elRef, instance } = useDraggable(() => ({ axis: axis.value, onDragEnd }))
//   <div ref="elRef" />            or            <div v-draggable="{ axis, onDragEnd }" />
//
// Options can be an object, a ref or a getter. The instance is created once
// per element, and only options that really changed reach it.

import { onScopeDispose, shallowRef, toValue, watch } from 'vue'
import type { App, MaybeRefOrGetter, ObjectDirective, ShallowRef } from 'vue'
import * as binders from './creators'
import type { Binding } from './binding'
import { watchState } from './nano'

type Create<T, O> = (el: HTMLElement, options: O) => Binding<T, O>

export interface Composable<T> {
  /** Put this on the element as its template ref. */
  elRef: ShallowRef<HTMLElement | null>
  /** Null until the element is mounted, and while a `v-if` has it removed. */
  instance: ShallowRef<T | null>
}

function createComposable<T, O extends object>(create: Create<T, O>) {
  return (options: MaybeRefOrGetter<O> = {} as O): Composable<T> => {
    const elRef = shallowRef<HTMLElement | null>(null)
    const instance = shallowRef<T | null>(null)
    let binding: Binding<T, O> | null = null

    const attach = (el: HTMLElement | null) => {
      binding?.destroy()
      binding = el ? create(el, toValue(options)) : null
      instance.value = binding?.instance ?? null
    }
    // Vue sets template refs once the element is in the document, so there is nothing to wait for.
    watch(elRef, attach, { flush: 'sync' })
    // The copy makes a mutated reactive object look different from the last one.
    watch(
      () => ({ ...toValue(options) }),
      (next) => binding?.update(next),
      { deep: true, flush: 'post' },
    )
    onScopeDispose(() => attach(null))
    return { elRef, instance }
  }
}

export const usePointrix = /* @__PURE__ */ createComposable(binders.pointrix)
export const useDraggable = /* @__PURE__ */ createComposable(binders.draggable)
export const useResizable = /* @__PURE__ */ createComposable(binders.resizable)
export const useGesturable = /* @__PURE__ */ createComposable(binders.gesturable)
export const useDropzone = /* @__PURE__ */ createComposable(binders.dropzone)
export const useSortable = /* @__PURE__ */ createComposable(binders.sortable)
export const useRotatable = /* @__PURE__ */ createComposable(binders.rotatable)
export const useSelectable = /* @__PURE__ */ createComposable(binders.selectable)
export const useViewport = /* @__PURE__ */ createComposable(binders.viewport)
export const useCanvasDrag = /* @__PURE__ */ createComposable(binders.canvasDrag)
export const useGroup = /* @__PURE__ */ createComposable(binders.group)
export const useVirtualSortable = /* @__PURE__ */ createComposable(binders.virtualSortable)
export const useNativeDrop = /* @__PURE__ */ createComposable(binders.nativeDrop)
/** Drag, resize and gesture on one element. Turning an option on or off adds or removes that part. */
export const useInteractable = /* @__PURE__ */ createComposable(binders.interactable)

/**
 * The state of an instance, as a ref:
 *
 *   const { elRef, instance } = useDraggable(options)
 *   const dragging = useInstanceState(instance, (d) => d.interacting)
 */
export function useInstanceState<T, R>(
  instance: ShallowRef<T | null>,
  read: (instance: T) => R,
): Readonly<ShallowRef<R | undefined>> {
  const state = shallowRef<R>()
  const update = () => {
    state.value = instance.value ? read(instance.value) : undefined
  }
  watch(instance, update, { immediate: true, flush: 'sync' })
  onScopeDispose(watchState(update))
  return state
}

function createDirective<T, O extends object>(create: Create<T, O>): ObjectDirective<HTMLElement, O | undefined> {
  const bindings = new WeakMap<HTMLElement, Binding<T, O>>()
  return {
    // Reads the options while rendering, so changing a reactive object in place gets here too.
    deep: true,
    mounted(el, { value }) {
      bindings.set(el, create(el, value ?? ({} as O)))
    },
    updated(el, { value }) {
      bindings.get(el)?.update(value ?? ({} as O))
    },
    beforeUnmount(el) {
      bindings.get(el)?.destroy()
      bindings.delete(el)
    },
  }
}

export const vDraggable = /* @__PURE__ */ createDirective(binders.draggable)
export const vResizable = /* @__PURE__ */ createDirective(binders.resizable)
export const vGesturable = /* @__PURE__ */ createDirective(binders.gesturable)
export const vDropzone = /* @__PURE__ */ createDirective(binders.dropzone)
export const vSortable = /* @__PURE__ */ createDirective(binders.sortable)
export const vRotatable = /* @__PURE__ */ createDirective(binders.rotatable)
export const vSelectable = /* @__PURE__ */ createDirective(binders.selectable)
export const vViewport = /* @__PURE__ */ createDirective(binders.viewport)
export const vGroup = /* @__PURE__ */ createDirective(binders.group)
export const vVirtualSortable = /* @__PURE__ */ createDirective(binders.virtualSortable)
export const vNativeDrop = /* @__PURE__ */ createDirective(binders.nativeDrop)
export const vInteractable = /* @__PURE__ */ createDirective(binders.interactable)

/** Registers every directive: `app.use(PointrixPlugin)`. */
export const PointrixPlugin = {
  install(app: App): void {
    app.directive('draggable', vDraggable)
    app.directive('resizable', vResizable)
    app.directive('gesturable', vGesturable)
    app.directive('dropzone', vDropzone)
    app.directive('sortable', vSortable)
    app.directive('rotatable', vRotatable)
    app.directive('selectable', vSelectable)
    app.directive('viewport', vViewport)
    app.directive('group', vGroup)
    app.directive('virtual-sortable', vVirtualSortable)
    app.directive('native-drop', vNativeDrop)
    app.directive('interactable', vInteractable)
  },
}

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
