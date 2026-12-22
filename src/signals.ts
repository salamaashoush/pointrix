import type { Binding } from './binding'
import { watchState } from './nano'

interface Runtime {
  /** Run `apply` with the result of `compute`, now and whenever it changes. */
  watch<T>(compute: () => T, apply: (value: T) => void): void
  onCleanup(fn: () => void): void
  /** Whether a ref may call `onCleanup`, which then runs when its element goes. Solid 2 does not allow it. */
  refCleanup: boolean
}

/** A ref callback that also carries the instance it created. */
export interface Handle<T> {
  (el: HTMLElement | null | undefined): void
  /** Null until the element exists, and again after cleanup. */
  readonly instance: T | null
}

/** Options as an object, or as a function that is tracked: a signal it reads updates the instance in place. */
export type Reactive<O> = O | (() => O)

/** Adapter for frameworks where a component runs once and signals do the updating. */
export function createSignalAdapter({ watch, onCleanup, refCleanup }: Runtime) {
  return function adapt<T, O extends object>(create: (el: HTMLElement, options: O) => Binding<T, O>) {
    return (options: Reactive<O> = {} as O): Handle<T> => {
      let binding: Binding<T, O> | null = null
      let element: HTMLElement | null = null
      let latest: O | undefined = typeof options === 'function' ? undefined : options

      const sync = () => {
        if (!element || !latest) return
        if (binding) binding.update(latest)
        else binding = create(element, latest)
      }
      const drop = () => {
        binding?.destroy()
        binding = null
      }
      const handle = (el: HTMLElement | null | undefined) => {
        if (el === element) return
        drop()
        element = el ?? null
        sync()
        // These frameworks never call a ref with null, and `Show` can remove an element long before its component goes.
        if (el && refCleanup) onCleanup(() => el === element && handle(null))
      }
      if (typeof options === 'function') {
        watch(options as () => O, (value) => {
          latest = value
          sync()
        })
      }
      onCleanup(() => {
        drop()
        element = null
      })
      return Object.defineProperty(handle, 'instance', { get: () => binding?.instance ?? null }) as unknown as Handle<T>
    }
  }
}

/** Builds a function that turns the state of an instance into a signal. */
export function createStateAdapter(
  createSignal: <R>(value: R | undefined) => readonly [() => R | undefined, (set: () => R | undefined) => unknown],
  onCleanup: (fn: () => void) => void,
) {
  /** `createInstanceState(drag, (d) => d.interacting)` */
  return function createInstanceState<T, R>(handle: Handle<T>, read: (instance: T) => R): () => R | undefined {
    const now = () => (handle.instance ? read(handle.instance) : undefined)
    const [state, setState] = createSignal<R>(now())
    onCleanup(watchState(() => setState(now)))
    return state
  }
}
