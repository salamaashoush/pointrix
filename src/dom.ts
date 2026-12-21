// Small DOM helpers every module shares.

export function find(target: HTMLElement | string): HTMLElement {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
  if (!el) throw new Error(`Element not found: ${target}`)
  return el
}

type Handlers = { [K in keyof DocumentEventMap]?: (e: DocumentEventMap[K]) => void }

/** Add several listeners. Returns the controller that removes them. */
export function listen(target: EventTarget, handlers: Handlers, options?: AddEventListenerOptions): AbortController {
  const controller = new AbortController()
  for (const type in handlers) {
    target.addEventListener(type, handlers[type as keyof Handlers] as EventListener, {
      ...options,
      signal: controller.signal,
    })
  }
  return controller
}

export function stop(e: Event): void {
  e.preventDefault()
  e.stopPropagation()
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

/** Elements where Space and Enter already mean something. */
const NATIVE_CONTROLS = 'a[href], button, input, select, textarea, summary'

/** Whether a key press on `target` may pick `item` up. */
export function isGrip(target: Element, item: Element, handle?: string | HTMLElement): boolean {
  if (handle) return target === item || (typeof handle === 'string' ? target.matches(handle) : target === handle)
  return target === item && !target.matches(NATIVE_CONTROLS)
}

/** Whether `target` is in the part of `item` that a pointer can hold. */
export function inHandle(target: Element, item: Element, handle?: string | HTMLElement): boolean {
  if (!handle) return true
  if (typeof handle !== 'string') return handle.contains(target)
  const found = target.closest(handle)
  return !!found && item.contains(found)
}

/** Direction of an arrow key, as x and y. */
export function arrow(key: string): [number, number] | undefined {
  return key === 'ArrowLeft'
    ? [-1, 0]
    : key === 'ArrowRight'
      ? [1, 0]
      : key === 'ArrowUp'
        ? [0, -1]
        : key === 'ArrowDown'
          ? [0, 1]
          : undefined
}
