// Dragging: axis, bounds, grid, momentum, modifiers, keyboard and drop zones

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext, Point } from './types'
import { applyModifiers, prefersReducedMotion, transitionTransform } from './types'
import { Space, readPlacement, writePlacement } from './space'
import type { Placement } from './space'
import { drops } from './drops'
import { setDraggableAttrs, setDraggingAttrs, clearDraggableAttrs, announce, getMessages } from './aria'

export interface DragOptions extends PointrixOptions {
  /** Enable ARIA attributes for accessibility (default: true) */
  aria?: boolean
  /**
   * Axis lock:
   *  - `'xy'` (default): free movement in both axes.
   *  - `'x'` / `'y'`: locked to one axis.
   *  - `'auto'`: lock to whichever axis the user moves first. Determined once
   *    per drag from the initial movement direction.
   */
  axis?: 'x' | 'y' | 'xy' | 'auto'
  handle?: string | HTMLElement
  bounds?: 'parent' | HTMLElement | { left?: number; top?: number; right?: number; bottom?: number }
  grid?: { x: number; y: number }
  /**
   * Momentum/inertia after release.
   * - `friction` is the share of velocity left after one second. Default 0.13,
   *   close to native scrolling. 0 stops at once, 1 never stops.
   * - `minSpeed` is px/s below which momentum stops. Default 5.
   * - `minVelocity` is px/s at lift-off required to start momentum. Default 10.
   */
  momentum?: boolean | { friction?: number; minSpeed?: number; minVelocity?: number }
  modifiers?: Modifier[]
  droppable?: boolean
  cursorChecker?: (action: 'idle' | 'grab' | 'grabbing') => string
  onDragStart?: (event: DragEvent) => void
  onDragMove?: (event: DragEvent) => void
  onDragEnd?: (event: DragEvent) => void
  /** The element came to rest: right after onDragEnd, or once momentum or a snap-back finishes. */
  onDragSettle?: (position: Point) => void
  /**
   * Keyboard dragging: Space or Enter picks up and drops, arrows move, Shift
   * moves further, Escape puts back. On by default unless `aria` is false.
   * `step` is in pixels (default 10, or one `grid` cell).
   */
  keyboard?: boolean | { step?: number; largeStep?: number }
}

export interface DragEvent extends InteractionEvent {
  /** Position of the element, as getPosition() returns it. */
  x: number
  y: number
  dx: number
  dy: number
  totalX: number
  totalY: number
  velocityX: number
  velocityY: number
}

/** Elements where Space and Enter already mean something. */
const NATIVE_CONTROLS = 'a[href], button, input, select, textarea, summary'

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export class Draggable extends Pointrix {
  private dragOptions: DragOptions
  private transform: Placement = { x: 0, y: 0, rest: '' }
  private startTransform = { x: 0, y: 0 }
  private space = new Space()
  private travelled = { x: 0, y: 0 }
  private bounds: Bounds | null = null
  private momentum = { vx: 0, vy: 0, frame: 0 }
  private detectedAxis: 'x' | 'y' | null = null
  private cachedSize = { width: 0, height: 0 }
  private stopTransition: (() => void) | null = null
  private bound = new AbortController()
  private dragBinding: AbortController | null = null
  /** One closure for the drop zones, so no arrow is allocated per frame. */
  private _boundGetRect: () => DOMRect = () => this.getRect()
  private modifierContext: ModifierContext = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    element: null as unknown as HTMLElement,
    startPosition: { x: 0, y: 0 },
    delta: { x: 0, y: 0 },
    size: { width: 0, height: 0 },
    pointer: null,
    scale: { x: 1, y: 1 },
    onScroll: () => this.followScroll(),
  }
  private pointerScratch = { x: 0, y: 0 }
  private cachedDragEvent: DragEvent = {
    target: null as unknown as HTMLElement,
    originalEvent: null as unknown as PointerEvent,
    pointers: [],
    isPrimary: true,
    cancelled: false,
    input: 'pointer',
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    totalX: 0,
    totalY: 0,
    velocityX: 0,
    velocityY: 0,
  }

  constructor(element: HTMLElement, options: DragOptions = {}) {
    super(element, options)
    this.dragOptions = { ...options }
    this.priority = 5
    this.maxPointers = 1

    this.setCursor('idle')
    if (options.aria !== false) setDraggableAttrs(element)

    const { signal } = this.bound
    element.addEventListener('keydown', this.onKeyDown, { signal })
    element.addEventListener('blur', () => this.endVirtual(), { signal })
  }

  private setCursor(action: 'idle' | 'grab' | 'grabbing'): void {
    const { styleCursor, cursorChecker } = this.dragOptions
    if (styleCursor === false) return
    this.element.style.cursor = cursorChecker ? cursorChecker(action) : action === 'grabbing' ? 'grabbing' : 'grab'
  }

  protected shouldHandleEvent(e: PointerEvent): boolean {
    const { handle } = this.dragOptions
    if (!handle) return true
    const target = e.target as Element
    if (typeof handle !== 'string') return handle.contains(target)
    const found = target.closest?.(handle)
    return !!found && this.element.contains(found)
  }

  /** Touching a moving element catches it, as it does in native scrolling. */
  protected handlePointerDown(): void {
    this.stopMotion()
  }

  private stopMotion(): void {
    if (this.momentum.frame) {
      cancelAnimationFrame(this.momentum.frame)
      this.momentum.frame = 0
      this.element.style.willChange = ''
    }
    if (this.stopTransition) {
      // Hold the element where it is on screen, not where it was heading.
      readPlacement(this.element, this.transform)
      this.stopTransition()
      writePlacement(this.element, this.transform)
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const { keyboard = this.dragOptions.aria !== false, handle, grid } = this.dragOptions
    if (!keyboard || e.altKey || e.ctrlKey || e.metaKey) return
    const target = e.target as Element
    const toggles = e.key === ' ' || e.key === 'Enter'

    if (!this.virtual) {
      const grip =
        target === this.element ||
        (typeof handle === 'string' ? target.matches(handle) : handle !== undefined && handle === target)
      if (!toggles || !grip || (!handle && target.matches(NATIVE_CONTROLS))) return
      e.preventDefault()
      e.stopPropagation()
      this.stopMotion()
      const rect = this.getRect()
      const origin = this.getOrigin()
      this.startVirtual(rect.left + rect.width / 2 - origin.x, rect.top + rect.height / 2 - origin.y)
      return
    }

    if (toggles) {
      e.preventDefault()
      e.stopPropagation()
      this.endVirtual()
      return
    }
    const arrow = ARROWS[e.key]
    if (!arrow) return
    e.preventDefault()
    e.stopPropagation()
    const { step = 10, largeStep = step * 5 } = typeof keyboard === 'object' ? keyboard : {}
    const distance = e.shiftKey ? largeStep : step
    const dx = arrow[0] * Math.max(distance, grid?.x ?? 0) * this.space.scaleX
    const dy = arrow[1] * Math.max(distance, grid?.y ?? 0) * this.space.scaleY
    const { x, y } = this.transform
    this.moveVirtual(dx, dy)
    // Held back by bounds: undo, or the way back would need the same number of presses.
    if (this.transform.x === x && this.transform.y === y) this.moveVirtual(-dx, -dy)
    this.element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  private resolveBounds(): Bounds | null {
    const { bounds } = this.dragOptions
    if (!bounds) return null
    const element = this.element
    const rect = this.getRect(element)
    let region: { left?: number; top?: number; right?: number; bottom?: number }
    if (bounds === 'parent') {
      region = this.getRect((element.offsetParent || element.ownerDocument.body) as HTMLElement)
    } else if ('nodeType' in bounds) {
      region = this.getRect(bounds)
    } else {
      region = bounds
    }
    // In transform space: the values of `transform` that keep the element inside the region.
    const { scaleX, scaleY } = this.space
    const { x, y } = this.transform
    const x1 = ((region.left ?? -Infinity) - rect.left) / scaleX + x
    const x2 = ((region.right ?? Infinity) - rect.right) / scaleX + x
    const y1 = ((region.top ?? -Infinity) - rect.top) / scaleY + y
    const y2 = ((region.bottom ?? Infinity) - rect.bottom) / scaleY + y
    // An element larger than its region pans across it, so the limits swap.
    return { left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) }
  }

  private fillContext(vx: number, vy: number, dx: number, dy: number): ModifierContext {
    const ctx = this.modifierContext
    ctx.position.x = this.transform.x
    ctx.position.y = this.transform.y
    ctx.velocity.x = vx
    ctx.velocity.y = vy
    ctx.element = this.element
    ctx.startPosition.x = this.startTransform.x
    ctx.startPosition.y = this.startTransform.y
    ctx.delta.x = dx
    ctx.delta.y = dy
    ctx.size!.width = this.cachedSize.width
    ctx.size!.height = this.cachedSize.height
    ctx.scale!.x = this.space.scaleX
    ctx.scale!.y = this.space.scaleY
    return ctx
  }

  protected handleStart(e: InteractionEvent): void {
    const element = this.element
    const options = this.dragOptions

    if (options.aria !== false) {
      setDraggingAttrs(element, true)
      announce(getMessages().dragPickedUp)
    }

    this.stopMotion()
    this.detectedAxis = null
    // Always from the DOM: a Resizable or the page's own code may have moved the element.
    readPlacement(element, this.transform)
    writePlacement(element, this.transform)
    this.startTransform.x = this.transform.x
    this.startTransform.y = this.transform.y
    this.space.capture(element)

    this.setCursor('grabbing')
    element.style.willChange = 'transform'

    const rect = this.getRect(element)
    this.cachedSize.width = rect.width / this.space.scaleX
    this.cachedSize.height = rect.height / this.space.scaleY
    this.bounds = this.resolveBounds()

    if (options.modifiers?.length) {
      const ctx = this.fillContext(0, 0, 0, 0)
      for (const mod of options.modifiers) mod.onStart?.(ctx)
    }

    if (!this.virtual) {
      this.dragBinding = new AbortController()
      element.ownerDocument.addEventListener(
        'scroll',
        () => {
          if (this.space.readScroll()) this.invalidate()
        },
        { capture: true, passive: true, signal: this.dragBinding.signal },
      )
    }

    options.onDragStart?.(this.createDragEvent(e, 0, 0))
    if (options.droppable) drops.manager?.onDragStart(element)
  }

  private followScroll(): void {
    if (!this.space.readScroll()) return
    this.invalidate()
    this.flush()
  }

  protected handleMove(e: InteractionEvent): void {
    const options = this.dragOptions
    const pointer = e.pointers[0]
    let dx = pointer.total.x
    let dy = pointer.total.y

    if (options.axis === 'auto' && this.detectedAxis === null && (dx !== 0 || dy !== 0)) {
      this.detectedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    const axis = options.axis === 'auto' ? this.detectedAxis : options.axis

    this.space.toLocal(dx, dy, !this.virtual, this.travelled)
    let x = this.startTransform.x + (axis === 'y' ? 0 : this.travelled.x)
    let y = this.startTransform.y + (axis === 'x' ? 0 : this.travelled.y)
    if (axis === 'x') dy = 0
    else if (axis === 'y') dx = 0

    if (options.grid) {
      x = Math.round(x / options.grid.x) * options.grid.x
      y = Math.round(y / options.grid.y) * options.grid.y
    }
    if (this.bounds) {
      x = Math.max(this.bounds.left, Math.min(x, this.bounds.right))
      y = Math.max(this.bounds.top, Math.min(y, this.bounds.bottom))
    }
    this.transform.x = x
    this.transform.y = y

    if (options.modifiers?.length) {
      const ctx = this.fillContext(pointer.velocity.x, pointer.velocity.y, pointer.delta.x, pointer.delta.y)
      ctx.pointer = this.clientPoint(pointer.current)
      applyModifiers(options.modifiers, ctx)
      this.transform.x = ctx.position.x
      this.transform.y = ctx.position.y
    }
    writePlacement(this.element, this.transform)

    const event = this.createDragEvent(e, dx, dy)
    options.onDragMove?.(event)
    if (options.droppable && this.isActive) {
      drops.manager?.onDragMove(this.element, pointer.current, event, this._boundGetRect)
    }
  }

  private clientPoint(p: Point): Point | null {
    if (this.virtual) return null
    this.pointerScratch.x = p.x
    this.pointerScratch.y = p.y
    if (this.dragOptions.origin) {
      const origin = this.getOrigin()
      this.pointerScratch.x += origin.x
      this.pointerScratch.y += origin.y
    }
    return this.pointerScratch
  }

  protected handleEnd(e: InteractionEvent, revert: boolean): void {
    const element = this.element
    const options = this.dragOptions
    const pointer = e.pointers[0]
    this.dragBinding?.abort()
    this.dragBinding = null

    if (options.aria !== false) {
      setDraggingAttrs(element, false)
      const messages = getMessages()
      announce(e.cancelled ? messages.dragCancelled : messages.dragDropped)
    }
    this.setCursor('grab')

    const dx = this.transform.x - this.startTransform.x
    const dy = this.transform.y - this.startTransform.y
    const from = { x: this.transform.x, y: this.transform.y }

    if (options.modifiers?.length) {
      const ctx = this.fillContext(pointer.velocity.x, pointer.velocity.y, dx, dy)
      ctx.pointer = null
      for (const mod of options.modifiers) mod.onEnd?.(ctx)
      if (!e.cancelled) {
        this.transform.x = ctx.position.x
        this.transform.y = ctx.position.y
      }
    }
    if (revert) {
      this.transform.x = this.startTransform.x
      this.transform.y = this.startTransform.y
    }

    const event = this.createDragEvent(e, dx, dy)
    if (options.droppable) {
      if (e.cancelled) drops.manager?.onDragCancel(element)
      else drops.manager?.onDragEnd(element, pointer.current, event, this._boundGetRect)
    }

    const jumped = this.transform.x !== from.x || this.transform.y !== from.y
    const flies =
      !jumped && !e.cancelled && e.input === 'pointer' && options.momentum && this.startMomentum(pointer.velocity)
    if (!flies) element.style.willChange = ''
    if (jumped) {
      if (!prefersReducedMotion()) {
        this.stopTransition = transitionTransform(element, 300, () => {
          this.stopTransition = null
          this.settle()
        })
      }
      writePlacement(element, this.transform)
    }

    options.onDragEnd?.(event)
    if (!flies && !this.stopTransition) this.settle()
  }

  private settle(): void {
    this.dragOptions.onDragSettle?.(this.getPosition())
  }

  private startMomentum(velocity: Point): boolean {
    const { momentum, axis } = this.dragOptions
    const { friction = 0.13, minSpeed = 5, minVelocity = 10 } = typeof momentum === 'object' ? momentum : {}
    const locked = axis === 'auto' ? this.detectedAxis : axis
    const m = this.momentum
    const local = { x: 0, y: 0 }
    this.space.toLocal(velocity.x, velocity.y, false, local)
    m.vx = locked === 'y' ? 0 : local.x
    m.vy = locked === 'x' ? 0 : local.y
    if (prefersReducedMotion() || Math.max(Math.abs(m.vx), Math.abs(m.vy)) <= minVelocity) return false

    let last = performance.now()
    const animate = (now: number) => {
      // The cap keeps a tab that was in the background from jumping.
      const dt = Math.max(0, Math.min(100, now - last)) / 1000
      last = now
      const decay = Math.pow(friction, dt)
      m.vx *= decay
      m.vy *= decay

      if (Math.abs(m.vx) < minSpeed && Math.abs(m.vy) < minSpeed) {
        m.frame = 0
        this.element.style.willChange = ''
        this.settle()
        return
      }

      const t = this.transform
      t.x += m.vx * dt
      t.y += m.vy * dt
      const b = this.bounds
      if (b) {
        if (t.x < b.left || t.x > b.right) {
          m.vx *= -0.5
          t.x = Math.max(b.left, Math.min(t.x, b.right))
        }
        if (t.y < b.top || t.y > b.bottom) {
          m.vy *= -0.5
          t.y = Math.max(b.top, Math.min(t.y, b.bottom))
        }
      }
      writePlacement(this.element, t)
      m.frame = requestAnimationFrame(animate)
    }
    m.frame = requestAnimationFrame(animate)
    return true
  }

  private createDragEvent(e: InteractionEvent, totalX: number, totalY: number): DragEvent {
    const pointer = e.pointers[0]
    const evt = this.cachedDragEvent
    evt.target = e.target
    evt.originalEvent = e.originalEvent
    evt.pointers = e.pointers
    evt.isPrimary = e.isPrimary
    evt.cancelled = e.cancelled
    evt.input = e.input
    evt.x = this.transform.x
    evt.y = this.transform.y
    evt.dx = pointer?.delta.x || 0
    evt.dy = pointer?.delta.y || 0
    evt.totalX = totalX
    evt.totalY = totalY
    evt.velocityX = pointer?.velocity.x || 0
    evt.velocityY = pointer?.velocity.y || 0
    return evt
  }

  /** Move the element, stopping any momentum. Keeps its rotation and scale. */
  setPosition(x: number, y: number): void {
    this.stopMotion()
    readPlacement(this.element, this.transform)
    this.transform.x = x
    this.transform.y = y
    writePlacement(this.element, this.transform)
  }

  getPosition(): Point {
    return { x: this.transform.x, y: this.transform.y }
  }

  /**
   * How far the element has moved through its content since the drag started,
   * in screen pixels, scrolling included.
   */
  getDisplacement(): Point {
    return { x: this.travelled.x * this.space.scaleX, y: this.travelled.y * this.space.scaleY }
  }

  /**
   * Update drag options in place. Safe mid-interaction: callbacks take effect
   * immediately, and data options apply from the next move.
   */
  updateOptions(partial: Partial<DragOptions>): void {
    super.updateOptions(partial)
    Object.assign(this.dragOptions, partial)
    if (('cursorChecker' in partial || 'styleCursor' in partial) && !this.interacting) {
      if (this.dragOptions.styleCursor === false) this.element.style.cursor = ''
      else this.setCursor('idle')
    }
  }

  destroy(): void {
    if (this.isActive && this.dragOptions?.droppable) drops.manager?.onDragCancel(this.element)
    super.destroy()
    // The constructor can get here through an already aborted signal, before the fields exist.
    this.bound?.abort()
    this.dragBinding?.abort()
    if (this.momentum) this.stopMotion()
    this.element.style.cursor = ''
    this.element.style.willChange = ''
    if (this.dragOptions?.aria !== false) clearDraggableAttrs(this.element)
  }
}

// Factory function
export function draggable(element: HTMLElement | string, options?: DragOptions): Draggable {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element

  if (!el) throw new Error(`Element not found: ${element}`)

  return new Draggable(el, options)
}

export default draggable
