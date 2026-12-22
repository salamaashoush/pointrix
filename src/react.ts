'use client'

// React hooks. Each returns a ref callback for the element:
//
//   const ref = useDraggable({ bounds: 'parent', onDragMove: (e) => setX(e.x) })
//   return <div ref={ref} />
//
// Inline callbacks and literals are fine: the instance is created once, and
// only options that really changed reach it. For imperative access pass a ref
// object as the second argument.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefCallback, RefObject } from 'react'
import * as binders from './creators'
import type { Binding } from './binding'
import { watchState } from './nano'

// React warns about layout effects while rendering on a server.
const useCommitEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function createHook<T, O extends object>(create: (el: HTMLElement, options: O) => Binding<T, O>) {
  return function useHook(options: O = {} as O, instanceRef?: RefObject<T | null>): RefCallback<HTMLElement> {
    const latest = useRef(options)
    latest.current = options
    const binding = useRef<Binding<T, O> | null>(null)
    const element = useRef<HTMLElement | null>(null)

    const ref = useCallback<RefCallback<HTMLElement>>(
      (el) => {
        if (el === element.current) return
        element.current = el
        binding.current?.destroy()
        binding.current = el ? create(el, latest.current) : null
        if (instanceRef) instanceRef.current = binding.current?.instance ?? null
      },
      [instanceRef],
    )
    useCommitEffect(() => binding.current?.update(options))
    return ref
  }
}

export const usePointrix = /* @__PURE__ */ createHook(binders.pointrix)
export const useDraggable = /* @__PURE__ */ createHook(binders.draggable)
export const useResizable = /* @__PURE__ */ createHook(binders.resizable)
export const useGesturable = /* @__PURE__ */ createHook(binders.gesturable)
export const useDropzone = /* @__PURE__ */ createHook(binders.dropzone)
export const useSortable = /* @__PURE__ */ createHook(binders.sortable)
export const useRotatable = /* @__PURE__ */ createHook(binders.rotatable)
export const useSelectable = /* @__PURE__ */ createHook(binders.selectable)
export const useViewport = /* @__PURE__ */ createHook(binders.viewport)
export const useCanvasDrag = /* @__PURE__ */ createHook(binders.canvasDrag)
export const useGroup = /* @__PURE__ */ createHook(binders.group)
export const useVirtualSortable = /* @__PURE__ */ createHook(binders.virtualSortable)
export const useNativeDrop = /* @__PURE__ */ createHook(binders.nativeDrop)
/** Drag, resize and gesture on one element. Turning an option on or off adds or removes that part. */
export const useInteractable = /* @__PURE__ */ createHook(binders.interactable)

/**
 * Render with the state of an instance. Pass the ref object that the hook got
 * as its second argument, and read a plain value:
 *
 *   const drag = useRef(null)
 *   const ref = useDraggable(options, drag)
 *   const dragging = useInstanceState(drag, (d) => d.interacting)
 */
export function useInstanceState<T, R extends string | number | boolean | null | undefined>(
  instanceRef: RefObject<T | null>,
  read: (instance: T) => R,
): R | undefined {
  const [state, setState] = useState<R>()
  const latest = useRef(read)
  latest.current = read
  useEffect(() => {
    const update = () => setState(instanceRef.current ? latest.current(instanceRef.current) : undefined)
    update()
    return watchState(update)
  }, [instanceRef])
  return state
}

/**
 * useMemo wrapper that memoizes a plain options object by shallow comparison
 * of its values. Handy when callers don't want to inline-memo every prop.
 *
 *   const opts = useStableOptions({ axis, bounds, onDragMove })
 *   const ref = useDraggable(opts)
 */
export function useStableOptions<T extends object>(options: T): T {
  const ref = useRef(options)
  // Shallow compare: if all values match by reference, keep the old object.
  const prev = ref.current
  let same = prev !== options && Object.keys(prev).length === Object.keys(options).length
  if (same) {
    for (const key in options) {
      if ((prev as Record<string, unknown>)[key] !== (options as Record<string, unknown>)[key]) {
        same = false
        break
      }
    }
  }
  if (!same) ref.current = options
  return ref.current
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

export default {
  usePointrix,
  useDraggable,
  useResizable,
  useGesturable,
  useDropzone,
  useSortable,
  useRotatable,
  useSelectable,
  useViewport,
  useCanvasDrag,
  useGroup,
  useVirtualSortable,
  useNativeDrop,
  useInteractable,
  useInstanceState,
  useStableOptions,
}
