import type { Binding } from './binding'

interface Runtime {
  /** Run `apply` with the result of `compute`, now and whenever it changes. */
  watch<T>(compute: () => T, apply: (value: T) => void): void
  onCleanup(fn: () => void): void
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
export function createSignalAdapter({ watch, onCleanup }: Runtime) {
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
