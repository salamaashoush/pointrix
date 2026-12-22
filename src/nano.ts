// Pointer engine: tracking, arbitration between instances, frame batching

import { find, listen, safely, stop } from './dom'

export interface Point {
  x: number
  y: number
}

export interface PointerState {
  id: number
  start: Point
  current: Point
  previous: Point
  delta: Point
  total: Point
  velocity: Point
  timestamp: number
}

export interface InteractionEvent {
  target: HTMLElement
  pointers: PointerState[]
  isPrimary: boolean
  originalEvent: PointerEvent
  /** Which of these keys are down now. Pressing one counts at once, without the pointer having to move. */
  shiftKey: boolean
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  /** True on the final event of an interaction that was cancelled instead of completed. */
  cancelled: boolean
  /** What is driving the interaction. */
  input: 'pointer' | 'keyboard'
}

/** One value for every pointer, or one for each kind. A kind that is left out gets the default. */
export type ByPointer<T> = T | { mouse?: T; touch?: T; pen?: T }

export interface PointrixOptions {
  onStart?: (event: InteractionEvent) => void
  onMove?: (event: InteractionEvent) => void
  onEnd?: (event: InteractionEvent) => void
  onCancel?: (event: InteractionEvent) => void
  onTap?: (event: InteractionEvent) => void
  onDoubleTap?: (event: InteractionEvent) => void
  onHold?: (event: InteractionEvent) => void
  /** Pixels of movement before the interaction starts (default 3). */
  threshold?: ByPointer<number>
  preventScroll?: boolean
  /**
   * Hold delay in ms before the interaction starts. Moving further than
   * `threshold` before it elapses gives the gesture back to the browser, so a
   * touch list can use `{ holdDelay: { touch: 200 }, touchAction: 'pan-y' }` and still scroll.
   */
  holdDelay?: ByPointer<number>
  holdDuration?: number // Duration in ms before onHold fires (default 600)
  holdRepeat?: number // Call onHold again every so many ms while the pointer stays (default 0, only once)
  doubleTapDelay?: number // Max ms between taps to register double-tap (default 300)
  mouseButtons?: number // Bitmask: 1=left, 2=right, 4=middle. 0=any. Default: the main button
  allowFrom?: string // CSS selector — only start if target matches
  ignoreFrom?: string // CSS selector — don't start if target matches
  touchAction?: string // CSS touch-action value (default 'none')
  styleCursor?: boolean // Whether to set cursor styles (default true)
  /**
   * Custom geometry resolver for this element. When set, every rect
   * measurement inside the library (bounds, handles, hit tests, sortable
   * item positions, etc.) goes through this function instead of
   * `element.getBoundingClientRect()`.
   *
   * Use cases:
   *  - SVG elements (DOMRect from getBoundingClientRect is in client coords
   *    but you may want element-space).
   *  - Virtualized lists where off-DOM rows have logical positions.
   *  - Canvas / WebGL overlays that project their own coordinate space.
   *  - Testing — avoids mocking getBoundingClientRect.
   */
  rectChecker?: (element: HTMLElement) => DOMRect
  /**
   * Coordinate origin for this interactable. All pointer coordinates
   * reported in events and used for hit testing are translated so the
   * origin's top-left is (0, 0).
   *
   * Pass an HTMLElement to use that element's current top-left (resolved
   * via `rectChecker` if set, else `getBoundingClientRect`), `'parent'` to
   * use the element's `offsetParent`, or `{ x, y }` for a static offset.
   *
   * Use cases: canvas editors whose coords should be relative to the
   * canvas, SVG roots, nested iframes, or any case where client-space
   * pointer coordinates are inconvenient.
   */
  origin?: HTMLElement | 'parent' | { x: number; y: number }
  /** Swallow the click a browser fires after a drag, so links and buttons do not activate (default true). */
  preventClick?: boolean
  /** Destroy the instance when this signal aborts. */
  signal?: AbortSignal
}

// All moves of a frame are applied together, in one callback for every instance.
const dirty = new Set<Pointrix>()
let frame = 0

const paints = new Set<() => void>()
let updating = false

/**
 * Call a function once at the end of the frame in which things move, or in the next frame if none is running.
 * Asking for a frame of your own from inside a callback would draw one frame late.
 */
export function nextPaint(draw: () => void): void {
  paints.add(draw)
  if (!updating) frame ||= requestAnimationFrame(runFrame)
}

function runFrame(): void {
  frame = 0
  updating = true
  const pending = [...dirty]
  dirty.clear()
  for (const instance of pending) {
    try {
      instance.update()
    } catch (e) {
      reportError(e)
    }
  }
  updating = false
  const draws = [...paints]
  paints.clear()
  for (const draw of draws) safely(draw)
}

let limit = 0
let running = 0

/** Cap how many interactions can run at once on the whole page. 0 means no limit. */
export function setMaxInteractions(n: number): void {
  limit = Math.max(0, n | 0)
}

export function getActiveInteractionCount(): number {
  return running
}

/** Stands in for a pointer event when none caused the callback. */
let sentinel: PointerEvent | undefined
const noEvent = () => (sentinel ??= new PointerEvent('pointermove'))

/** Controls that need the pointer for themselves: a drag starting here would break typing and selection. */
const EDITABLE = 'input, textarea, select, option, [contenteditable]:not([contenteditable="false"])'

const VIRTUAL = -1

const forPointer = (value: ByPointer<number> | undefined, e: PointerEvent): number | undefined =>
  typeof value === 'object' ? value[e.pointerType as 'mouse'] : value

export interface Monitor {
  /** Any interaction on the page started: a drag, a resize, a gesture or a sort. */
  onStart?: (event: InteractionEvent, instance: Pointrix) => void
  onMove?: (event: InteractionEvent, instance: Pointrix) => void
  onEnd?: (event: InteractionEvent, instance: Pointrix) => void
  /** The drop zone under a dragged element changed. */
  onOver?: (zone: HTMLElement | null, draggable: HTMLElement) => void
}
const monitors = new Set<Monitor>()

/** Watch every interaction on the page. Returns what stops it. */
export function monitor(handlers: Monitor): () => void {
  const own = { ...handlers }
  monitors.add(own)
  return () => void monitors.delete(own)
}

/** Hear of everything that can change `interacting`, `isOver` or `isActive` of an instance. */
export const watchState = (changed: () => void): (() => void) =>
  monitor({ onStart: changed, onEnd: changed, onOver: changed })

export function notify<K extends keyof Monitor>(name: K, ...args: Parameters<NonNullable<Monitor[K]>>): void {
  for (const m of monitors) safely(() => (m[name] as ((...a: unknown[]) => void) | undefined)?.(...args))
}

/** What is known about an element: its instances, and which one has the pointer. */
interface Registration {
  instances: Pointrix[]
  active: Pointrix | null
  listeners: AbortController[]
  /** Its touchmove listener is there. */
  guarded?: boolean
}
const registry = new WeakMap<HTMLElement, Registration>()

/** What was made on an element. */
export const instancesOf = (el: HTMLElement): readonly Pointrix[] => registry.get(el)?.instances ?? []

/** Events an inner element already took, so nested interactables do not all move at once. */
const claimed = new WeakSet<Event>()

export class Pointrix {
  protected priority: number = 0 // Higher priority wins
  _element: HTMLElement
  _options: PointrixOptions
  _pointers: PointerState[] = []
  _active = false
  /** The last event that told which keys are down. */
  _modifiers: PointerEvent | KeyboardEvent | undefined
  /** Pointers past this count are ignored, so a second finger cannot make a drag jump. */
  _maxPointers = Infinity
  /** Pointers needed before the interaction starts. */
  _minPointers = 1
  /** Observers follow every pointer without claiming it, and take over once they start. */
  _observer = false
  /** True while the interaction is driven by keys. */
  _virtual = false
  /** False when the element only hosts what is dragged, and keeps its own styles. */
  _styled: boolean
  _lastUpdate = 0
  _lastMove = 0
  _forced = false
  _moved = false
  _enabled = true
  _destroyed = false
  /** True once `onStart` was called, so `onEnd` only follows a start. */
  _told = false
  _holdTimer: ReturnType<typeof setTimeout> | undefined
  _holdEventTimer: ReturnType<typeof setTimeout> | undefined
  _lastTap = 0
  _lastTapTarget: EventTarget | null = null
  _listening: AbortController | undefined
  _signal: AbortController | undefined
  _event = {} as InteractionEvent
  /** What the press that is being followed asks for. */
  _hold: number | undefined
  _slack = 3
  _down: PointerEvent | undefined
  /** The last real event, so callbacks see its modifier keys and pointer type. */
  _latest: PointerEvent | undefined
  /** Only modifiers are run again, which is no news for a screen reader. */
  _quiet = false
  /** Callbacks of this instance are running, and what they belong to is not over. */
  _busy = false

  constructor(element: HTMLElement, options: PointrixOptions = {}, styled = true) {
    this._element = element
    this._options = { ...options }
    this._styled = styled

    let entry = registry.get(element)
    if (!entry) {
      entry = { instances: [], active: null, listeners: [] }
      registry.set(element, entry)
      const some = (test: (i: Pointrix) => boolean) => registry.get(element)?.instances.some(test)
      entry.listeners.push(
        listen(element, {
          pointerdown: (e) => Pointrix._route(registry.get(element)!, e),
          // Images and links start a native drag, which would cancel the pointer mid-way.
          dragstart: (e) => some((i) => i._pointers.length > 0) && e.preventDefault(),
        }),
      )
    }
    entry.instances.push(this)
    this._guard()
    if (styled) styleSurface(element, this._options.touchAction)

    const { signal } = this._options
    // Later, because a subclass is not finished constructing yet.
    if (signal?.aborted) queueMicrotask(() => this.destroy())
    else if (signal) this._signal = listen(signal, { abort: () => this.destroy() })
  }

  /**
   * touch-action is fixed when a touch starts. When it allows panning, only a
   * touchmove listener that was already there can stop the scroll after a hold.
   */
  _guard(): void {
    const { touchAction = 'none' } = this._options
    const entry = registry.get(this._element)
    // A host whose items refuse touch scrolling need not slow its own down.
    if (!entry || entry.guarded || (!this._styled && touchAction === 'none')) return
    entry.guarded = true
    entry.listeners.push(
      listen(
        this._element,
        {
          touchmove: (e) =>
            e.cancelable &&
            entry.instances.some((i) => i._active && i._options.preventScroll !== false) &&
            e.preventDefault(),
        },
        { passive: false },
      ),
    )
  }

  /** Decide which instance on an element takes a pointer. */
  static _route(entry: Registration, e: PointerEvent): void {
    for (const i of entry.instances) if (i._observer && i._accepts(e)) i._addPointer(e)
    if (claimed.has(e)) return
    let taker = entry.instances.find((i) => i._observer && i._active) ?? entry.active
    if (!taker) {
      for (const i of entry.instances) {
        if (!i._observer && (!taker || i.priority > taker.priority) && i._accepts(e)) taker = i
      }
    }
    if (!taker) return
    // Also when it has no use for another pointer: an outer element would drag it along.
    claimed.add(e)
    if (!taker._observer) taker._addPointer(e)
  }

  get enabled(): boolean {
    return this._enabled
  }
  set enabled(value: boolean) {
    this._enabled = value
    if (!value) this.cancel()
  }

  get interacting(): boolean {
    return this._active
  }

  /**
   * Cancel an in-progress interaction. Fires onCancel, then onEnd, with
   * `event.cancelled` set, and never drops. No-op when nothing is active.
   *
   * @param revert put the element back where the interaction found it, which is
   *   what Escape and a pointer taken over by the browser do (default false)
   */
  cancel(revert = false): void {
    this._finish(noEvent(), true, revert)
  }

  /**
   * Return a rect for `el` (default: this element), routed through
   * `rectChecker` if configured.
   */
  getRect(el: HTMLElement = this._element): DOMRect {
    return this._options.rectChecker?.(el) ?? el.getBoundingClientRect()
  }

  /** The offset the library subtracts from raw pointer coordinates. */
  getOrigin(): { x: number; y: number } {
    const { origin } = this._options
    const from = origin === 'parent' ? (this._element.offsetParent as HTMLElement | null) : origin
    if (!from) return { x: 0, y: 0 }
    if (!('nodeType' in from)) return { x: from.x, y: from.y }
    const { left, top } = this.getRect(from)
    return { x: left, y: top }
  }

  /** Update options in place, with no teardown. Safe to call mid-interaction. */
  updateOptions(partial: Partial<PointrixOptions>): void {
    Object.assign(this._options, partial)
    this._guard()
    if ('touchAction' in partial && this._styled) styleSurface(this._element, partial.touchAction)
  }

  // Hooks for subclasses. The matching option callback runs right after each.
  _onStart(_e: InteractionEvent): void {}
  _onMove(_e: InteractionEvent): void {}
  _onEnd(_e: InteractionEvent, _revert: boolean): void {}
  _onPointer(_cancelled = false): void {}
  _wants(_e: PointerEvent): boolean {
    return true
  }
  /** What `grab` takes at its centre. */
  _grip(): HTMLElement {
    return this._element
  }
  /** Whether movement in this direction may start the interaction. */
  _heads(_dx: number, _dy: number): boolean {
    return true
  }

  _accepts(e: PointerEvent): boolean {
    const { mouseButtons, ignoreFrom, allowFrom } = this._options
    const target = e.target as Element
    // The path sees into components, where `target` is only the host.
    const path = e.composedPath() as Element[]
    const inside = path.slice(0, path.indexOf(this._element))
    return (
      this._enabled &&
      (mouseButtons ? !!(e.buttons & mouseButtons) : mouseButtons === 0 || e.button < 1) &&
      !(ignoreFrom && target.closest(ignoreFrom)) &&
      (allowFrom ? !!target.closest(allowFrom) : !inside.some((el) => el.matches?.(EDITABLE))) &&
      this._wants(e)
    )
  }

  _track(id: number, x: number, y: number, timestamp: number): void {
    this._pointers.push({
      id,
      start: { x, y },
      current: { x, y },
      previous: { x, y },
      delta: { x: 0, y: 0 },
      total: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      timestamp,
    })
    if (this._pointers.length > 1) return
    if (!this._observer) registry.get(this._element)!.active = this
    // From the document, so pointers are not lost outside the element.
    this._listening = listen(
      this._element.ownerDocument,
      {
        pointermove: (e) => this._pointerMove(e),
        pointerup: (e) => this._pointerUp(e, false),
        pointercancel: (e) => this._pointerUp(e, true),
        keydown: (e) => {
          this._press(e)
          if (e.key !== 'Escape' || !this._active) return
          stop(e)
          this.cancel(true)
        },
        keyup: (e) => this._press(e),
        // A long press would open it over the drag, and so does the button on a Mac when that is what drags.
        contextmenu: (e) => {
          const { mouseButtons = 1 } = this._options
          if (!this._virtual && (this._active || mouseButtons & 2)) stop(e)
        },
      },
      { capture: true, passive: false },
    )
  }

  /** Shift and its like change what the same place of the pointer means. */
  _press(e: KeyboardEvent): void {
    if (this._virtual || !/^(Shift|Alt|Control|Meta)$/.test(e.key)) return
    this._modifiers = e
    if (this._active) this._invalidate()
  }

  /** Returns true if this instance took the pointer. */
  _addPointer(e: PointerEvent): boolean {
    if (this._virtual) this.cancel()
    if (this._destroyed) return false
    if (this._pointers.length >= this._maxPointers) return false
    const { preventScroll, onHold, holdDuration = 600, holdDelay, threshold } = this._options
    this._hold = forPointer(holdDelay, e)
    this._slack = forPointer(threshold, e) ?? 3
    this._down = this._latest = this._modifiers = e
    if (preventScroll !== false) e.preventDefault()

    const { x, y } = this.getOrigin()
    this._track(e.pointerId, e.clientX - x, e.clientY - y, e.timeStamp)
    this._onPointer()
    if (!this._pointers.length) return true

    this._clearTimers()
    if (onHold) {
      const held = () => {
        if (this._active) return
        const { holdRepeat } = this._options
        if (holdRepeat) this._holdEventTimer = setTimeout(held, holdRepeat)
        this._options.onHold?.(this._createEvent(e))
      }
      this._holdEventTimer = setTimeout(held, holdDuration)
    }
    if (this._hold) this._holdTimer = setTimeout(() => this._start(e), this._hold)
    else if (!this._slack) this._start(e)
    return true
  }

  _pointerMove(e: PointerEvent): void {
    const pointer = this._pointers.find((p) => p.id === e.pointerId)
    if (!pointer) return
    // The release went elsewhere: to a dialog, a context menu, or a handler that stopped it.
    if (e.pointerType === 'mouse' && !e.buttons) {
      this._pointerUp(e, true)
      return
    }
    this._modifiers = e
    const { current, start } = pointer
    let x = e.clientX
    let y = e.clientY
    if (this._options.origin) {
      const origin = this.getOrigin()
      x -= origin.x
      y -= origin.y
    }
    if (current.x === x && current.y === y) return
    current.x = x
    current.y = y
    this._lastMove = performance.now()
    this._latest = e

    if (!this._active && Math.hypot(x - start.x, y - start.y) >= this._slack) {
      // Moved before the hold completed: this was a scroll or a swipe.
      if (this._hold) {
        this._release()
        return
      }
      if (!this._heads(x - start.x, y - start.y)) {
        this._passOn()
        return
      }
      this._start(e)
    }
    if (this._active) {
      if (this._options.preventScroll !== false) e.preventDefault()
      this._schedule()
    }
  }

  _pointerUp(e: PointerEvent, cancelled: boolean): void {
    const index = this._pointers.findIndex((p) => p.id === e.pointerId)
    if (index < 0) return
    if (this._pointers.length > 1) {
      this._flush()
      this._pointers.splice(index, 1)
      this._onPointer(cancelled)
      return
    }
    const tapped = !this._active && !cancelled && this._minPointers < 2
    const event = this._createEvent(e)
    this._finish(e, cancelled, cancelled)
    if (!tapped) return

    const { onTap, onDoubleTap, doubleTapDelay = 300 } = this._options
    const doubled = e.timeStamp - this._lastTap < doubleTapDelay && this._lastTapTarget === e.target
    // The event is used again by whatever the first callback starts.
    const second = doubled && { ...event }
    onTap?.(event)
    this._lastTap = e.timeStamp
    // A third tap starts over.
    this._lastTapTarget = doubled ? null : e.target
    if (second && !this._destroyed) onDoubleTap?.(second)
  }

  /** Leave the pointer to the next interaction further out, such as the list a row sits in. */
  _passOn(): void {
    const down = this._down!
    this._release()
    claimed.delete(down)
    for (let el = this._element.parentElement; el; el = el.parentElement) {
      const entry = registry.get(el)
      if (entry) Pointrix._route(entry, down)
    }
  }

  _start(e: PointerEvent): void {
    this._within(() => this._begins(e))
  }

  _within(fn: () => void): void {
    const was = this._busy
    this._busy = true
    try {
      fn()
    } finally {
      this._busy = was
    }
  }

  _begins(e: PointerEvent): void {
    if (this._active || this._pointers.length < this._minPointers) return
    // A gesture takes the place of the drag that runs on its element.
    const replaced = this._observer && registry.get(this._element)!.active?._active ? 1 : 0
    if (limit && running - replaced >= limit) {
      this._release()
      return
    }
    if (this._observer) {
      for (const other of registry.get(this._element)!.instances.filter((i) => !i._observer)) other.cancel()
      // The end callback of the other one may have cancelled or destroyed us.
      if (!this._pointers.length) return
    }

    this._clearTimers()
    this._active = true
    this._moved = this._told = false
    this._lastUpdate = 0
    this._lastMove = performance.now()
    running++
    for (const { id } of this._pointers) {
      try {
        // Capture keeps events coming while the pointer is over an iframe.
        this._element.setPointerCapture(id)
      } catch {
        // The pointer is synthetic or already gone. The document listeners still work.
      }
    }

    const event = this._createEvent(e)
    safely(() => this._onStart(event))
    if (!this._active) return
    this._told = true
    safely(() => this._options.onStart?.(event))
    if (monitors.size) notify('onStart', event, this)
  }

  /**
   * Programmatically start an interaction from a PointerEvent, regardless of
   * threshold or hold delay. Useful for starting a drag from another element,
   * such as a toolbar button.
   */
  startFromEvent(e: PointerEvent): void {
    if (this._active || !this._enabled || !registry.get(this._element)?.instances.includes(this)) return
    // The event may still bubble to the element, or have been there already.
    claimed.add(e)
    if (this._pointers.some((p) => p.id === e.pointerId) || this._addPointer(e)) this._start(e)
  }

  /** Take a pointer that was pressed somewhere else as if it had been here, with the threshold and all. */
  _adopt(e: PointerEvent): boolean {
    if (this._active || !this._accepts(e)) return false
    claimed.add(e)
    return this._addPointer(e)
  }

  /**
   * Pick the element up without a pointer, at its centre. Together with
   * `moveBy`, `release` and `cancel` this lets anything drive it: keys, a
   * gamepad, voice. Returns false when it is disabled or busy, which includes
   * its own callbacks.
   */
  grab(): boolean {
    if (this._pointers.length || !this._enabled || this._destroyed || this._busy) return false
    const { left, top, width, height } = this.getRect(this._grip())
    const { x, y } = this.getOrigin()
    this._virtual = true
    this._latest = this._modifiers = undefined
    this._track(VIRTUAL, left + width / 2 - x, top + height / 2 - y, performance.now())
    this._start(noEvent())
    if (!this._active) this._release()
    return this._active
  }

  /** Move what `grab` picked up, in screen pixels. */
  moveBy(dx: number, dy: number): void {
    if (!this._virtual) return
    const { current } = this._pointers[0]
    current.x += dx
    current.y += dy
    this.update()
  }

  /** Let go of what `grab` picked up, which drops it. */
  release(): void {
    if (this._virtual) this._finish(noEvent(), false, false)
  }

  /** Run the modifiers again where the element is now, for example after the window was resized. */
  reflow(): void {
    if (this._active) {
      this._invalidate()
      return
    }
    this._quiet = true
    if (this.grab()) {
      this._forced = true
      this.update()
      this.release()
    }
    this._quiet = false
  }

  _schedule(): void {
    dirty.add(this)
    frame ||= requestAnimationFrame(runFrame)
  }

  /** Ask for a frame even though no pointer moved, for example because the page scrolled. */
  _invalidate(): void {
    this._forced = true
    this._schedule()
  }

  /** Apply movement that arrived since the last frame, so a quick release is not lost. */
  _flush(): void {
    if (dirty.delete(this)) safely(() => this.update())
  }

  _finish(e: PointerEvent, cancelled: boolean, revert: boolean): void {
    this._within(() => this._ends(e, cancelled, revert))
  }

  _ends(e: PointerEvent, cancelled: boolean, revert: boolean): void {
    if (this._active && !cancelled) {
      this._flush()
      // Holding still before letting go is not a throw.
      const idle = performance.now() - this._lastMove - 20
      const decay = idle > 0 ? Math.exp(-idle / 50) : 1
      for (const { velocity } of this._pointers) {
        velocity.x *= decay
        velocity.y *= decay
      }
    }
    // Also false when a callback run by the flush cancelled or destroyed us.
    if (!this._active) {
      this._release()
      return
    }

    const event = this._createEvent(e)
    event.cancelled = cancelled
    if (this._moved && !this._virtual && this._options.preventClick !== false) this._swallowClick(e === sentinel)
    this._release()

    safely(() => this._onEnd(event, revert))
    if (!this._told) return
    if (monitors.size) notify('onEnd', event, this)
    if (this._destroyed) return
    if (cancelled) safely(() => this._options.onCancel?.(event))
    this._options.onEnd?.(event)
  }

  /** Forget all pointers and listeners without telling anyone. */
  _release(): void {
    if (this._active) running--
    this._active = this._forced = this._virtual = false
    this._clearTimers()
    this._listening?.abort()
    // Replaced, not emptied: the end and tap events still show the last pointer.
    this._pointers = []
    dirty.delete(this)
    const entry = registry.get(this._element)
    if (entry?.active === this) entry.active = null
  }

  /** @param held the pointer is still down, as after Escape, so the click comes whenever it is let go */
  _swallowClick(held: boolean): void {
    const soon = () => setTimeout(() => click.abort(), 50)
    const click = listen(
      this._element.ownerDocument,
      {
        click: (e) => {
          if (e.composedPath().includes(this._element)) stop(e)
        },
        // Where the right button drags, its menu opens on release.
        contextmenu: (e) => stop(e),
        pointerup: soon,
        pointercancel: soon,
        pointerdown: () => click.abort(),
      },
      { capture: true },
    )
    if (!held) soon()
  }

  _clearTimers(): void {
    clearTimeout(this._holdTimer)
    clearTimeout(this._holdEventTimer)
  }

  update(): void {
    if (!this._active) return
    // As `_within`, without making a function every frame.
    const was = this._busy
    this._busy = true
    try {
      this._moves()
    } finally {
      this._busy = was
    }
  }

  _moves(): void {
    const now = performance.now()
    const dt = this._lastUpdate ? now - this._lastUpdate : 16
    this._lastUpdate = now

    // Exponential smoothing over ~50ms, independent of the display's refresh rate.
    const alpha = 1 - Math.exp(-dt / 50)
    let changed = this._forced
    this._forced = false

    for (const { current, previous, start, delta, total, velocity } of this._pointers) {
      delta.x = current.x - previous.x
      delta.y = current.y - previous.y
      if (delta.x || delta.y) changed = this._moved = true
      total.x = current.x - start.x
      total.y = current.y - start.y
      if (dt > 0) {
        velocity.x += ((delta.x / dt) * 1000 - velocity.x) * alpha
        velocity.y += ((delta.y / dt) * 1000 - velocity.y) * alpha
      }
      previous.x = current.x
      previous.y = current.y
    }

    if (changed) {
      const event = this._createEvent(this._latest ?? noEvent())
      this._onMove(event)
      if (this._active) this._options.onMove?.(event)
      if (monitors.size && this._active) notify('onMove', event, this)
    }
  }

  /** Mutates and returns one event per instance, so a drag allocates nothing per frame. */
  _createEvent(originalEvent: PointerEvent): InteractionEvent {
    const event = this._event
    event.target = this._element
    event.pointers = this._pointers
    event.isPrimary = originalEvent.isPrimary
    event.originalEvent = originalEvent
    const { shiftKey, altKey, ctrlKey, metaKey } = this._modifiers ?? originalEvent
    Object.assign(event, { shiftKey, altKey, ctrlKey, metaKey })
    event.cancelled = false
    event.input = this._virtual ? 'keyboard' : 'pointer'
    return event
  }

  destroy(): void {
    this._destroyed = true
    const cutShort = this._active && this._told
    this._release()
    if (cutShort && monitors.size) {
      const event = this._createEvent(noEvent())
      event.cancelled = true
      notify('onEnd', event, this)
    }
    this._signal?.abort()
    const entry = registry.get(this._element)
    const index = entry?.instances.indexOf(this) ?? -1
    if (index < 0) return
    entry!.instances.splice(index, 1)
    if (this._styled && !entry!.instances.some((i) => i._styled)) styleSurface(this._element)
    if (entry!.instances.length) return
    registry.delete(this._element)
    for (const l of entry!.listeners) l.abort()
  }
}

/** Keep the browser from scrolling or selecting text instead of dragging. No second argument undoes it. */
export function styleSurface(el: HTMLElement, ...touchAction: Array<string | undefined>): void {
  const on = touchAction.length > 0
  el.style.touchAction = on ? (touchAction[0] ?? 'none') : ''
  el.style.userSelect = el.style.webkitUserSelect = on ? 'none' : ''
}

/** Track pointers on an element, given itself or by selector. */
export function pointrix(element: HTMLElement | string, options?: PointrixOptions): Pointrix {
  return new Pointrix(find(element), options)
}

export default pointrix
