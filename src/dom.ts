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

/** Report what a callback throws and go on, so it cannot leave an interaction half finished. */
export function safely(fn: () => void): void {
  try {
    fn()
  } catch (e) {
    reportError(e)
  }
}

/** Add or remove the classes of an option, which may name several. */
export function mark(el: Element | undefined, classes: string | undefined, on: boolean): void {
  for (const name of classes?.split(' ') ?? []) if (name) el?.classList.toggle(name, on)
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
  if ((target as HTMLElement).isContentEditable) return false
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

/** `toggle` picks up and drops. */
export type KeyAction = 'toggle' | 'cancel' | 'up' | 'down' | 'left' | 'right'
/** What each key does, by its `KeyboardEvent.key`. */
export type Keys = Record<string, KeyAction>

const KEYS: Keys = {
  ' ': 'toggle',
  Enter: 'toggle',
  Escape: 'cancel',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}
const STEPS: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

/** What a key press asks for: `toggle`, `cancel`, or a direction as x and y. */
export function keyAction(e: KeyboardEvent, keyboard: unknown): 'toggle' | 'cancel' | [number, number] | undefined {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const action = ((keyboard as { keys?: Keys } | undefined)?.keys ?? KEYS)[e.key]
  return STEPS[action] ?? action
}
