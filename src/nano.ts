// Pointer engine: tracking, arbitration between instances, frame batching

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
  /** True on the final event of an interaction that was cancelled instead of completed. */
  cancelled: boolean
  /** What is driving the interaction. */
  input: 'pointer' | 'keyboard'
}

export interface PointrixOptions {
  onStart?: (event: InteractionEvent) => void
  onMove?: (event: InteractionEvent) => void
  onEnd?: (event: InteractionEvent) => void
  onCancel?: (event: InteractionEvent) => void
  onTap?: (event: InteractionEvent) => void
  onDoubleTap?: (event: InteractionEvent) => void
  onHold?: (event: InteractionEvent) => void
  threshold?: number // Movement threshold before starting interaction
  preventScroll?: boolean
  /**
   * Hold delay in ms before the interaction starts. Moving further than
   * `threshold` before it elapses gives the gesture back to the browser, so a
   * touch list can use `{ holdDelay: 200, touchAction: 'pan-y' }` and still scroll.
   */
  holdDelay?: number
  holdDuration?: number // Duration in ms before onHold fires (default 600)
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

// Shared RAF scheduler for all instances.
// dirtyInstances is the only set we actually iterate per frame — we explicitly
// re-schedule from update() when an instance still needs frames (inertia, etc.),
// so there is no O(n) scan across every active instance every frame.
let rafId: number | null = null
const dirtyInstances: Set<Pointrix> = new Set()

// Cached sentinel event to avoid allocating a new PointerEvent every frame (lazily initialized)
let SENTINEL_MOVE_EVENT: PointerEvent | null = null
function getSentinelEvent(): PointerEvent {
  if (!SENTINEL_MOVE_EVENT && typeof PointerEvent !== 'undefined') {
    SENTINEL_MOVE_EVENT = new PointerEvent('pointermove')
  }
  return SENTINEL_MOVE_EVENT!
}

// Scratch array reused across frames to avoid allocating during iteration.
// dirtyInstances is drained into this, then update() runs can safely re-add.
const _pending: Pointrix[] = []

// Concurrent-interaction cap. 0 = unlimited. Matches interact.js's
// Interact.maxInteractions(n).
let _maxInteractions = 0
let _activeInteractionCount = 0

/**
 * Set the maximum number of interactions that can be active simultaneously
 * across all Pointrix instances. 0 (default) means unlimited. Matches the semantics
 * of `interact.maxInteractions(n)` from interact.js.
 */
export function setMaxInteractions(n: number): void {
  _maxInteractions = Math.max(0, n | 0)
}

export function getActiveInteractionCount(): number {
  return _activeInteractionCount
}

function scheduleUpdate() {
  if (rafId !== null) return

  rafId = requestAnimationFrame(() => {
    rafId = null
    if (dirtyInstances.size === 0) return

    // Drain the dirty set into a scratch array, then iterate. update() may
    // re-add the instance for continued animation (momentum/inertia) without
    // conflicting with Set iteration.
    let i = 0
    for (const instance of dirtyInstances) _pending[i++] = instance
    _pending.length = i
    dirtyInstances.clear()

    for (let j = 0; j < i; j++) _pending[j].update()

    // Clear references for GC
    for (let j = 0; j < i; j++) _pending[j] = null as unknown as Pointrix
    _pending.length = 0

    // Re-schedule if any instance still wants frames (inertia, momentum).
    if (dirtyInstances.size > 0) scheduleUpdate()
  })
}

/** Controls that need the pointer for themselves: a drag starting here would break typing and selection. */
const EDITABLE = 'input, textarea, select, option, [contenteditable=""], [contenteditable="true"]'

const VIRTUAL_POINTER = -1

export class Pointrix {
  protected element: HTMLElement
  protected options: PointrixOptions
  protected pointers = new Map<number, PointerState>()
  protected pointersCache: PointerState[] = []
  protected isActive = false
  protected priority: number = 0 // Higher priority wins
  /** Pointers past this count are ignored, so a second finger cannot make a drag jump. */
  protected maxPointers = Infinity
  /** Pointers needed before the interaction starts. */
  protected minPointers = 1
  /** Observers follow every pointer without claiming it, and take over once they start. */
  protected observer = false
  /** True while the interaction is driven by keys. */
  protected virtual = false
  private lastUpdate = 0
  private lastMove = 0
  private forced = false
  private moved = false
  private _enabled = true
  private holdTimer: ReturnType<typeof setTimeout> | null = null
  private holdEventTimer: ReturnType<typeof setTimeout> | null = null
  private lastTapTime = 0
  private lastTapTarget: EventTarget | null = null
  private listening: AbortController | null = null
  private destroyed = false
  private _originScratch = { x: 0, y: 0 }
  private _cachedEvent: InteractionEvent = {
    target: null as unknown as HTMLElement,
    pointers: [],
    isPrimary: true,
    originalEvent: null as unknown as PointerEvent,
    cancelled: false,
    input: 'pointer',
  }

  private static elementInstances = new WeakMap<HTMLElement, Pointrix[]>()
  private static activeInstance = new WeakMap<HTMLElement, Pointrix>()
  private static elementListeners = new WeakMap<HTMLElement, AbortController>()
  /** Events an inner element already took, so nested interactables do not all move at once. */
  private static claimed = new WeakSet<Event>()

  constructor(element: HTMLElement, options: PointrixOptions = {}) {
    this.element = element
    this.options = { ...options }

    const existing = Pointrix.elementInstances.get(element)
    if (existing) {
      existing.push(this)
    } else {
      Pointrix.elementInstances.set(element, [this])
      element.style.touchAction = this.options.touchAction ?? 'none'
      element.style.userSelect = 'none'
      element.style.webkitUserSelect = 'none'
      Pointrix.listen(element)
    }

    const { signal } = this.options
    if (signal?.aborted) this.destroy()
    else signal?.addEventListener('abort', () => this.destroy(), { once: true })
  }

  private static listen(element: HTMLElement): void {
    const controller = new AbortController()
    const { signal } = controller
    Pointrix.elementListeners.set(element, controller)
    element.addEventListener('pointerdown', (e) => Pointrix.route(element, e), { signal })
    // Images and links start a native drag, which would cancel the pointer mid-way.
    element.addEventListener(
      'dragstart',
      (e) => {
        if (Pointrix.elementInstances.get(element)?.some((i) => i.pointers.size > 0)) e.preventDefault()
      },
      { signal },
    )
    // touch-action is fixed when a touch starts. When it allows panning, only a
    // touchmove listener that was already there can stop the scroll after a hold.
    element.addEventListener(
      'touchmove',
      (e) => {
        if (!e.cancelable) return
        if (Pointrix.elementInstances.get(element)?.some((i) => i.isActive && i.options.preventScroll !== false)) {
          e.preventDefault()
        }
      },
      { signal, passive: false },
    )
  }

  /** Decide which instance on an element takes a pointer. */
  private static route(element: HTMLElement, e: PointerEvent): void {
    const instances = Pointrix.elementInstances.get(element)
    if (!instances) return

    for (const instance of instances) {
      if (instance.observer && instance.accepts(e)) instance.addPointer(e)
    }
    if (Pointrix.claimed.has(e)) return
    if (instances.some((i) => i.observer && i.isActive)) return

    const active = Pointrix.activeInstance.get(element)
    if (active) {
      if (active.addPointer(e)) Pointrix.claimed.add(e)
      return
    }

    let best: Pointrix | null = null
    for (const instance of instances) {
      if (instance.observer || (best && instance.priority <= best.priority)) continue
      if (instance.accepts(e)) best = instance
    }
    if (best?.addPointer(e)) Pointrix.claimed.add(e)
  }

  get enabled(): boolean {
    return this._enabled
  }
  set enabled(value: boolean) {
    this._enabled = value
    if (!value) this.cancel()
  }

  get interacting(): boolean {
    return this.isActive
  }

  /**
   * Cancel an in-progress interaction. Fires onCancel, then onEnd, with
   * `event.cancelled` set, and never drops. No-op when nothing is active.
   *
   * @param revert put the element back where the interaction found it, which is
   *   what Escape and a pointer taken over by the browser do (default false)
   */
  cancel(revert = false): void {
    if (this.pointers.size === 0) return
    this.finish(getSentinelEvent(), true, revert)
  }

  /**
   * Return a rect for `el` (default: `this.element`), routed through
   * `rectChecker` if configured. Prefer this over direct
   * `element.getBoundingClientRect()` calls so custom geometry consistently
   * applies to parent / bounds / related elements too.
   */
  getRect(el: HTMLElement = this.element): DOMRect {
    return this.options.rectChecker ? this.options.rectChecker(el) : el.getBoundingClientRect()
  }

  /**
   * The origin offset the library subtracts from raw pointer coordinates.
   * Resolved on each call so scroll and resize are followed.
   */
  getOrigin(): { x: number; y: number } {
    const out = { x: 0, y: 0 }
    this.resolveOriginInto(out)
    return out
  }

  private resolveOriginInto(out: { x: number; y: number }): void {
    const { origin } = this.options
    out.x = 0
    out.y = 0
    if (!origin) return
    const el = origin === 'parent' ? (this.element.offsetParent as HTMLElement | null) : origin
    if (!el) return
    if ('nodeType' in el) {
      const r = this.getRect(el)
      out.x = r.left
      out.y = r.top
    } else {
      out.x = el.x
      out.y = el.y
    }
  }

  /**
   * Update options in place, with no teardown. Safe to call mid-interaction.
   */
  updateOptions(partial: Partial<PointrixOptions>): void {
    Object.assign(this.options, partial)
    if ('touchAction' in partial) {
      this.element.style.touchAction = this.options.touchAction ?? 'none'
    }
  }

  // Hooks for subclasses. The matching option callback runs right after each.
  protected handleStart(_e: InteractionEvent): void {}
  protected handleMove(_e: InteractionEvent): void {}
  protected handleEnd(_e: InteractionEvent, _revert: boolean): void {}
  /** A pointer left but others are still down. */
  protected handlePointerLoss(): void {}
  protected handlePointerDown(): void {}

  protected shouldHandleEvent(_e: PointerEvent): boolean {
    return true
  }

  protected accepts(e: PointerEvent): boolean {
    if (!this._enabled) return false
    const { mouseButtons, ignoreFrom, allowFrom } = this.options
    if (mouseButtons ? !(e.buttons & mouseButtons) : mouseButtons === undefined && e.button > 0) return false
    const target = e.target as Element | null
    if (target?.closest) {
      if (ignoreFrom && target.closest(ignoreFrom)) return false
      if (allowFrom && !target.closest(allowFrom)) return false
      if (!allowFrom && target !== this.element) {
        const editable = target.closest(EDITABLE)
        if (editable && editable !== this.element && this.element.contains(editable)) return false
      }
    }
    return this.shouldHandleEvent(e)
  }

  private rebuildPointersCache(): void {
    const cache = this.pointersCache
    cache.length = 0
    for (const p of this.pointers.values()) cache.push(p)
  }

  private track(id: number, x: number, y: number, timestamp: number): void {
    this.pointers.set(id, {
      id,
      start: { x, y },
      current: { x, y },
      previous: { x, y },
      delta: { x: 0, y: 0 },
      total: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      timestamp,
    })
    this.rebuildPointersCache()
  }

  /** Returns true if this instance took the pointer. */
  private addPointer(e: PointerEvent): boolean {
    if (this.virtual) this.cancel()
    if (this.pointers.size >= this.maxPointers) return false
    if (this.options.preventScroll !== false) e.preventDefault()

    this.resolveOriginInto(this._originScratch)
    this.track(e.pointerId, e.clientX - this._originScratch.x, e.clientY - this._originScratch.y, e.timeStamp)
    if (this.pointers.size === 1) {
      if (!this.observer) Pointrix.activeInstance.set(this.element, this)
      this.listenToDocument()
    }
    this.handlePointerDown()

    if (this.options.onHold) {
      if (this.holdEventTimer) clearTimeout(this.holdEventTimer)
      this.holdEventTimer = setTimeout(() => {
        this.holdEventTimer = null
        if (this.pointers.size > 0 && !this.isActive) this.options.onHold?.(this.createEvent(e))
      }, this.options.holdDuration ?? 600)
    }

    const { holdDelay = 0, threshold } = this.options
    if (holdDelay > 0) {
      if (this.holdTimer) clearTimeout(this.holdTimer)
      this.holdTimer = setTimeout(() => {
        this.holdTimer = null
        if (!this.isActive && this.pointers.size > 0) this.start(e)
      }, holdDelay)
    } else if (threshold === 0 && !this.isActive) {
      this.start(e)
    }
    return true
  }

  /** Follow the pointers from the document, so they are not lost outside the element. */
  private listenToDocument(): void {
    this.listening?.abort()
    this.listening = new AbortController()
    const { signal } = this.listening
    const doc = this.element.ownerDocument
    doc.addEventListener('pointermove', this.onPointerMove, { signal, passive: this.options.preventScroll === false })
    doc.addEventListener('pointerup', this.onPointerUp, { signal })
    doc.addEventListener('pointercancel', this.onPointerCancel, { signal })
    doc.addEventListener('keydown', this.onEscape, { signal, capture: true })
  }

  private onEscape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !this.isActive) return
    e.preventDefault()
    e.stopPropagation()
    this.cancel(true)
  }

  private onPointerMove = (e: PointerEvent): void => {
    const pointer = this.pointers.get(e.pointerId)
    if (!pointer) return

    this.resolveOriginInto(this._originScratch)
    const x = e.clientX - this._originScratch.x
    const y = e.clientY - this._originScratch.y
    if (pointer.current.x === x && pointer.current.y === y) return
    pointer.current.x = x
    pointer.current.y = y
    this.lastMove = performance.now()

    if (!this.isActive) {
      const distance = Math.hypot(x - pointer.start.x, y - pointer.start.y)
      if (distance >= (this.options.threshold ?? 3)) {
        this.clearHoldEvent()
        if (this.holdTimer) {
          // Moved before the hold completed: this was a scroll or a swipe.
          this.release()
          return
        }
        this.start(e)
      }
    }

    if (this.isActive) {
      if (this.options.preventScroll !== false) e.preventDefault()
      dirtyInstances.add(this)
      scheduleUpdate()
    }
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return
    if (this.pointers.size > 1) {
      this.dropPointer(e.pointerId)
      return
    }
    if (this.isActive) {
      this.finish(e, false, false)
      return
    }

    const event = this.createEvent(e)
    this.release()
    if (this.minPointers > 1) return
    this.options.onTap?.(event)
    const delay = this.options.doubleTapDelay ?? 300
    if (this.options.onDoubleTap && e.timeStamp - this.lastTapTime < delay && this.lastTapTarget === e.target) {
      this.options.onDoubleTap(event)
    }
    this.lastTapTime = e.timeStamp
    this.lastTapTarget = e.target
  }

  private onPointerCancel = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return
    if (this.pointers.size > 1) this.dropPointer(e.pointerId)
    else this.finish(e, true, true)
  }

  private dropPointer(id: number): void {
    if (this.isActive) this.flush()
    this.pointers.delete(id)
    this.rebuildPointersCache()
    this.handlePointerLoss()
  }

  private start(e: PointerEvent): void {
    if (this.pointers.size < this.minPointers) return
    if (_maxInteractions > 0 && _activeInteractionCount >= _maxInteractions) {
      this.release()
      return
    }

    if (this.observer) {
      for (const other of Pointrix.elementInstances.get(this.element) ?? []) {
        if (other !== this && !other.observer) other.cancel()
      }
    }

    this.clearHoldTimers()
    this.isActive = true
    this.moved = false
    this.lastUpdate = 0
    this.lastMove = performance.now()
    _activeInteractionCount++

    if (!this.virtual) {
      // Capture keeps events coming while the pointer is over an iframe.
      for (const id of this.pointers.keys()) {
        try {
          this.element.setPointerCapture?.(id)
        } catch {
          // The pointer is synthetic or already gone. The document listeners still work.
        }
      }
    }

    const event = this.createEvent(e)
    this.handleStart(event)
    this.options.onStart?.(event)
  }

  /**
   * Programmatically start an interaction from a PointerEvent. Registers the
   * pointer and begins immediately, regardless of threshold or hold delay.
   * Useful for starting a drag from another element, such as a toolbar button.
   */
  startFromEvent(e: PointerEvent): void {
    if (this.isActive || this.pointers.has(e.pointerId)) return
    if (this.addPointer(e) && !this.isActive) this.start(e)
  }

  /** Drive the interaction with keys, from a point such as the element's centre. */
  protected startVirtual(x: number, y: number): boolean {
    if (this.pointers.size > 0 || !this._enabled) return false
    this.virtual = true
    this.track(VIRTUAL_POINTER, x, y, performance.now())
    Pointrix.activeInstance.set(this.element, this)
    this.listenToDocument()
    this.start(getSentinelEvent())
    return this.isActive
  }

  protected moveVirtual(dx: number, dy: number): void {
    const pointer = this.pointers.get(VIRTUAL_POINTER)
    if (!pointer) return
    pointer.current.x += dx
    pointer.current.y += dy
    this.update()
  }

  protected endVirtual(): void {
    if (this.virtual) this.finish(getSentinelEvent(), false, false)
  }

  /** Ask for a frame even though no pointer moved, for example because the page scrolled. */
  protected invalidate(): void {
    if (!this.isActive) return
    this.forced = true
    dirtyInstances.add(this)
    scheduleUpdate()
  }

  /** Apply movement that arrived since the last frame, so a quick release is not lost. */
  protected flush(): void {
    if (dirtyInstances.delete(this)) this.update()
  }

  private finish(e: PointerEvent, cancelled: boolean, revert: boolean): void {
    const wasActive = this.isActive
    if (!wasActive) {
      this.release()
      return
    }
    if (!cancelled) {
      this.flush()
      // A callback run by the flush may have cancelled or destroyed us.
      if (!this.isActive) return
      const idle = performance.now() - this.lastMove - 20
      if (idle > 0) {
        const decay = Math.exp(-idle / 50)
        for (const p of this.pointersCache) {
          p.velocity.x *= decay
          p.velocity.y *= decay
        }
      }
    }

    const event = this.createEvent(e)
    event.cancelled = cancelled
    this.isActive = false
    _activeInteractionCount--
    if (this.moved && !this.virtual && this.options.preventClick !== false) this.swallowClick()
    // Subclasses and callbacks still get the last pointer, which `release` would clear.
    const last = this.pointersCache
    this.pointersCache = []
    this.release()

    this.handleEnd(event, revert)
    if (cancelled) this.options.onCancel?.(event)
    this.options.onEnd?.(event)
    if (event.pointers === last) event.pointers = this.pointersCache
    event.cancelled = false
  }

  /** Forget all pointers and listeners without telling anyone. */
  private release(): void {
    this.clearHoldTimers()
    this.listening?.abort()
    this.listening = null
    this.pointers.clear()
    this.pointersCache.length = 0
    this.forced = false
    this.virtual = false
    dirtyInstances.delete(this)
    if (Pointrix.activeInstance.get(this.element) === this) Pointrix.activeInstance.delete(this.element)
  }

  private swallowClick(): void {
    const controller = new AbortController()
    this.element.ownerDocument.addEventListener(
      'click',
      (e) => {
        if (!this.element.contains(e.target as Node)) return
        e.preventDefault()
        e.stopPropagation()
        controller.abort()
      },
      { capture: true, signal: controller.signal },
    )
    setTimeout(() => controller.abort(), 50)
  }

  private clearHoldEvent(): void {
    if (this.holdEventTimer) clearTimeout(this.holdEventTimer)
    this.holdEventTimer = null
  }

  private clearHoldTimers(): void {
    this.clearHoldEvent()
    if (this.holdTimer) clearTimeout(this.holdTimer)
    this.holdTimer = null
  }

  update(): void {
    if (!this.isActive || this.pointers.size === 0) return

    const now = performance.now()
    const dt = this.lastUpdate === 0 ? 16 : now - this.lastUpdate
    this.lastUpdate = now

    // Exponential smoothing over ~50ms, independent of the display's refresh rate.
    const alpha = dt > 0 ? 1 - Math.exp(-dt / 50) : 0.3
    let changed = this.forced
    this.forced = false

    for (const pointer of this.pointers.values()) {
      const dx = pointer.current.x - pointer.previous.x
      const dy = pointer.current.y - pointer.previous.y
      pointer.delta.x = dx
      pointer.delta.y = dy

      if (dx !== 0 || dy !== 0) {
        changed = true
        this.moved = true
        pointer.total.x = pointer.current.x - pointer.start.x
        pointer.total.y = pointer.current.y - pointer.start.y
        if (dt > 0) {
          pointer.velocity.x += ((dx / dt) * 1000 - pointer.velocity.x) * alpha
          pointer.velocity.y += ((dy / dt) * 1000 - pointer.velocity.y) * alpha
        }
        pointer.previous.x = pointer.current.x
        pointer.previous.y = pointer.current.y
      } else if (dt > 0) {
        pointer.velocity.x *= 1 - alpha
        pointer.velocity.y *= 1 - alpha
      }
    }

    if (changed) {
      const event = this.createEvent(getSentinelEvent())
      this.handleMove(event)
      this.options.onMove?.(event)
    }
  }

  /** Mutates and returns one event per instance, so a drag allocates nothing per frame. */
  protected createEvent(originalEvent: PointerEvent): InteractionEvent {
    const evt = this._cachedEvent
    evt.target = this.element
    evt.pointers = this.pointersCache
    evt.isPrimary = originalEvent.isPrimary
    evt.originalEvent = originalEvent
    evt.input = this.virtual ? 'keyboard' : 'pointer'
    return evt
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    if (this.isActive) {
      this.isActive = false
      _activeInteractionCount--
    }
    this.release()

    const instances = Pointrix.elementInstances.get(this.element)
    if (!instances) return
    const index = instances.indexOf(this)
    if (index >= 0) instances.splice(index, 1)
    if (instances.length === 0) {
      Pointrix.elementInstances.delete(this.element)
      Pointrix.elementListeners.get(this.element)?.abort()
      Pointrix.elementListeners.delete(this.element)
      this.element.style.touchAction = ''
      this.element.style.userSelect = ''
      this.element.style.webkitUserSelect = ''
    }
  }
}

// Simple factory function — convenience wrapper around `new Pointrix(...)`
// that accepts either an element reference or a CSS selector.
export function pointrix(element: HTMLElement | string, options?: PointrixOptions): Pointrix {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element

  if (!el) throw new Error(`Element not found: ${element}`)

  return new Pointrix(el, options)
}

export default pointrix
