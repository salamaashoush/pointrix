// What every framework adapter shares: one instance per element, options that
// follow the render, and callbacks that never cause any work.

import type { Draggable, DragOptions } from './drag'
import type { Resizable, ResizeOptions } from './resize'
import type { Gesturable, GestureOptions } from './gesture'

export interface Bindable<O> {
  destroy(): void
  updateOptions(partial: Partial<O>): void
}

export interface Binding<T, O> {
  readonly instance: T
  update(options: O): void
  destroy(): void
}

type Bag = Record<string, unknown>
type AnyFn = (...args: unknown[]) => unknown

function isPlain(v: unknown): v is Bag {
  return typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype
}

/** Inline literals such as `grid={{ x: 10, y: 10 }}` are new on every render without being a change. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!isPlain(a) || !isPlain(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k]))
}

/**
 * Create an instance whose callbacks always reach the newest options.
 * `update` passes on only what changed, so inline handlers cost nothing.
 */
export function bind<T extends Bindable<O>, O extends object>(
  create: (el: HTMLElement, options: O) => T,
  el: HTMLElement,
  options: O,
): Binding<T, O> {
  let latest = options as Bag
  const routes: Bag = {}

  const resolve = (key: string): unknown => {
    const value = latest[key]
    if (typeof value !== 'function') return value
    return (routes[key] ??= (...args: unknown[]) => (latest[key] as AnyFn | undefined)?.(...args))
  }

  let applied: Bag = {}
  for (const key in latest) applied[key] = resolve(key)
  const instance = create(el, { ...applied } as O)

  return {
    instance,
    update(next) {
      // The same object can come with new values: Svelte and Vue pass on state that was mutated.
      latest = next as Bag
      const now: Bag = {}
      const changed: Bag = {}
      let dirty = false
      for (const key in latest) now[key] = resolve(key)
      for (const key in { ...applied, ...now }) {
        if (same(applied[key], now[key])) continue
        changed[key] = now[key]
        dirty = true
      }
      applied = now
      if (dirty) instance.updateOptions(changed as Partial<O>)
    },
    destroy: () => instance.destroy(),
  }
}

export interface InteractableOptions {
  drag?: boolean | DragOptions
  resize?: boolean | ResizeOptions
  gesture?: boolean | GestureOptions
}

export interface InteractableInstance {
  drag: Draggable | null
  resize: Resizable | null
  gesture: Gesturable | null
}

type Part = keyof InteractableInstance
type Creators = {
  drag: (el: HTMLElement, options: DragOptions) => Draggable
  resize: (el: HTMLElement, options: ResizeOptions) => Resizable
  gesture: (el: HTMLElement, options: GestureOptions) => Gesturable
}

/** Several interactions on one element. Each part comes and goes with its option. */
export function bindInteractable(
  creators: Creators,
  el: HTMLElement,
  options: InteractableOptions,
): Binding<InteractableInstance, InteractableOptions> {
  const instance: InteractableInstance = { drag: null, resize: null, gesture: null }
  const parts: Partial<Record<Part, Binding<Bindable<object>, object>>> = {}
  const update = (next: InteractableOptions) => {
    for (const part of ['drag', 'resize', 'gesture'] as const) {
      const wanted = next[part]
      const bound = parts[part]
      if (!wanted) {
        bound?.destroy()
        delete parts[part]
        instance[part] = null
        continue
      }
      const partOptions: object = wanted === true ? {} : wanted
      if (bound) {
        bound.update(partOptions)
        continue
      }
      const created = bind(creators[part] as (el: HTMLElement, o: object) => Bindable<object>, el, partOptions)
      parts[part] = created
      ;(instance as Record<Part, unknown>)[part] = created.instance
    }
  }
  update(options)
  return {
    instance,
    update,
    destroy: () => update({}),
  }
}
