// Dragging: axis, bounds, grid, momentum, modifiers, keyboard and drop zones

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext, Point } from './types'
import { applyModifiers, prefersReducedMotion, runModifiers } from './types'
import { arrow, clamp, find, inHandle, isGrip, listen, stop } from './dom'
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

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export class Draggable extends Pointrix {
  _drag: DragOptions
  _place: Placement = { x: 0, y: 0, rest: '' }
  _from: Point = { x: 0, y: 0 }
  _space = new Space()
  _bounds: Bounds | undefined
  _axis: DragOptions['axis']
  /** Ends whatever moves the element after release: momentum or a snap-back. */
  _halt: (() => void) | undefined
  _keys: AbortController
  _context = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    delta: { x: 0, y: 0 },
    size: { width: 0, height: 0 },
    onScroll: () => {
      this._space.follow()
      this._flush()
    },
  } as unknown as ModifierContext
  _dragEvent = {} as DragEvent

  constructor(element: HTMLElement, options: DragOptions = {}) {
    super(element, options)
    this._drag = { ...options }
    this.priority = 5
    this._maxPointers = 1
    this._setCursor('idle')
    if (options.aria !== false) setDraggableAttrs(element)
    this._keys = listen(element, { keydown: (e) => this._keyDown(e), blur: () => this._endVirtual() })
  }

  _setCursor(action: 'idle' | 'grab' | 'grabbing'): void {
    const { styleCursor, cursorChecker } = this._drag
    if (styleCursor === false) return
    this._element.style.cursor = cursorChecker ? cursorChecker(action) : action === 'grabbing' ? action : 'grab'
  }

  _wants(e: PointerEvent): boolean {
    return inHandle(e.target as Element, this._element, this._drag.handle)
  }

  /** Touching a moving element catches it, as it does in native scrolling. */
  _onPointer(): void {
    this._halt?.()
  }

  _keyDown(e: KeyboardEvent): void {
    const { aria, handle, grid } = this._drag
    const keyboard = this._drag.keyboard ?? aria !== false
    if (!keyboard || e.altKey || e.ctrlKey || e.metaKey) return
    const direction = arrow(e.key)

    if (e.key === ' ' || e.key === 'Enter') {
      if (this._virtual) {
        stop(e)
        this._endVirtual()
      } else if (isGrip(e.target as Element, this._element, handle)) {
        stop(e)
        this._halt?.()
        const { left, top, width, height } = this.getRect()
        const { x, y } = this.getOrigin()
        this._startVirtual(left + width / 2 - x, top + height / 2 - y)
      }
    } else if (direction && this._virtual) {
      stop(e)
      const { step = 10, largeStep = step * 5 } = keyboard === true ? {} : keyboard
      const distance = e.shiftKey ? largeStep : step
      const dx = direction[0] * Math.max(distance, grid?.x ?? 0) * this._space.scaleX
      const dy = direction[1] * Math.max(distance, grid?.y ?? 0) * this._space.scaleY
      const { x, y } = this._place
      this._moveVirtual(dx, dy)
      // Held back by bounds: undo, or the way back would need the same number of presses.
      if (this._place.x === x && this._place.y === y) this._moveVirtual(-dx, -dy)
      this._element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }

  /** The values of `transform` that keep the element inside its region. */
  _findBounds(): Bounds | undefined {
    const { bounds } = this._drag
    if (!bounds) return
    const el = this._element
    const rect = this.getRect()
    const region: Partial<Bounds> =
      bounds === 'parent'
        ? this.getRect((el.offsetParent || el.ownerDocument.body) as HTMLElement)
        : 'nodeType' in bounds
          ? this.getRect(bounds)
          : bounds
    const { scaleX, scaleY } = this._space
    const { x, y } = this._place
    const x1 = ((region.left ?? -Infinity) - rect.left) / scaleX + x
    const x2 = ((region.right ?? Infinity) - rect.right) / scaleX + x
    const y1 = ((region.top ?? -Infinity) - rect.top) / scaleY + y
    const y2 = ((region.bottom ?? Infinity) - rect.bottom) / scaleY + y
    // An element larger than its region pans across it, so the limits swap.
    return { left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) }
  }

  _fillContext(velocity: Point | undefined, dx: number, dy: number, pointer: Point | null): ModifierContext {
    const c = this._context
    c.position.x = this._place.x
    c.position.y = this._place.y
    c.velocity.x = velocity?.x ?? 0
    c.velocity.y = velocity?.y ?? 0
    c.delta.x = dx
    c.delta.y = dy
    c.pointer = pointer
    return c
  }

  _onStart(e: InteractionEvent): void {
    const el = this._element
    const { aria, modifiers, onDragStart, droppable, axis } = this._drag
    if (aria !== false) {
      setDraggingAttrs(el, true)
      announce(getMessages().dragPickedUp)
    }

    this._halt?.()
    this._axis = axis
    // Always from the DOM: a Resizable or the page's own code may have moved the element.
    const { x, y } = readPlacement(el, this._place)
    this._from = { x, y }
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._drag.rectChecker)
      this._space.capture(el, this._place, this._virtual ? undefined : () => this._invalidate(), () => ({
        x: this._place.x - x,
        y: this._place.y - y,
      }))
    this._setCursor('grabbing')
    el.style.willChange = 'transform'
    this._bounds = this._findBounds()

    if (modifiers?.length) {
      const { width, height } = this.getRect()
      const { scaleX, scaleY } = this._space
      const c = this._fillContext(undefined, 0, 0, null)
      c.element = el
      c.startPosition = { x, y }
      c.size = { width: width / scaleX, height: height / scaleY }
      c.scale = { x: scaleX, y: scaleY }
      runModifiers(modifiers, 'onStart', c)
    }
    onDragStart?.(this._toDragEvent(e, 0, 0))
    if (droppable) drops.manager?.onDragStart(el)
  }

  _onMove(e: InteractionEvent): void {
    const { grid, modifiers, onDragMove, droppable, origin } = this._drag
    const { total, velocity, delta, current } = e.pointers[0]
    const { _place: place, _from: from, _bounds: b } = this
    if (this._axis === 'auto' && (total.x || total.y)) this._axis = Math.abs(total.x) > Math.abs(total.y) ? 'x' : 'y'
    const axis = this._axis

    const moved = this._space.toLocal(total.x, total.y)
    place.x = from.x + (axis === 'y' ? 0 : moved.x)
    place.y = from.y + (axis === 'x' ? 0 : moved.y)
    if (grid) {
      place.x = Math.round(place.x / grid.x) * grid.x
      place.y = Math.round(place.y / grid.y) * grid.y
    }
    if (b) {
      place.x = clamp(place.x, b.left, b.right)
      place.y = clamp(place.y, b.top, b.bottom)
    }
    if (modifiers?.length) {
      let pointer: Point | null = this._virtual ? null : current
      if (pointer && origin) {
        const { x, y } = this.getOrigin()
        pointer = { x: current.x + x, y: current.y + y }
      }
      const { position } = applyModifiers(modifiers, this._fillContext(velocity, delta.x, delta.y, pointer))
      place.x = position.x
      place.y = position.y
    }
    writePlacement(this._element, place)

    const event = this._toDragEvent(e, axis === 'y' ? 0 : total.x, axis === 'x' ? 0 : total.y)
    onDragMove?.(event)
    if (droppable && this._active) drops.manager?.onDragMove(this._element, current, event, () => this.getRect())
  }

  _onEnd(e: InteractionEvent, revert: boolean): void {
    const el = this._element
    const { aria, modifiers, droppable, momentum, onDragEnd } = this._drag
    const { _place: place, _from: from } = this
    const { velocity, current } = e.pointers[0]
    const { cancelled } = e
    this._space.release()
    this._setCursor('grab')
    el.style.willChange = ''
    if (aria !== false) {
      setDraggingAttrs(el, false)
      announce(getMessages()[cancelled ? 'dragCancelled' : 'dragDropped'])
    }

    const { x, y } = place
    const event = this._toDragEvent(e, x - from.x, y - from.y)
    if (modifiers?.length) {
      const c = this._fillContext(velocity, x - from.x, y - from.y, null)
      runModifiers(modifiers, 'onEnd', c)
      if (!cancelled) Object.assign(place, c.position)
    }
    if (revert) Object.assign(place, from)
    event.x = place.x
    event.y = place.y

    if (droppable) {
      if (cancelled) drops.manager?.onDragCancel(el)
      else drops.manager?.onDragEnd(el, current, event, () => this.getRect())
    }

    let resting = true
    if (place.x !== x || place.y !== y) resting = !this._glide()
    else if (momentum && !cancelled && e.input === 'pointer') resting = !this._throw(velocity)
    onDragEnd?.(event)
    if (resting) this._settle()
  }

  _settle(): void {
    this._drag.onDragSettle?.(this.getPosition())
  }

  /** Move to the current placement with a transition. Returns false if motion is unwanted. */
  _glide(): boolean {
    const el = this._element
    const animate = !prefersReducedMotion()
    if (animate) {
      const { transition } = el.style
      el.style.transition = 'transform 300ms cubic-bezier(0.25, 1, 0.5, 1)'
      const end = () => {
        clearTimeout(timer)
        this._halt = undefined
        el.style.transition = transition
      }
      const timer = setTimeout(() => {
        end()
        this._settle()
      }, 320)
      this._halt = () => {
        // Hold the element where it is on screen, not where it was heading.
        readPlacement(el, this._place)
        end()
        writePlacement(el, this._place)
      }
    }
    writePlacement(el, this._place)
    return animate
  }

  /** Keep moving with the speed of the release. Returns false if it was too slow for that. */
  _throw(velocity: Point): boolean {
    const { momentum } = this._drag
    const { friction = 0.13, minSpeed = 5, minVelocity = 10 } = momentum === true ? {} : momentum || {}
    const { _place: place, _bounds: b, _axis: axis } = this
    const v = this._space._invert(velocity.x, velocity.y)
    if (axis === 'y') v.x = 0
    if (axis === 'x') v.y = 0
    const slower = (limit: number) => Math.max(Math.abs(v.x), Math.abs(v.y)) <= limit
    if (prefersReducedMotion() || slower(minVelocity)) return false

    let last = performance.now()
    const step = (now: number) => {
      // The cap keeps a tab that was in the background from jumping.
      const dt = clamp(now - last, 0, 100) / 1000
      last = now
      const decay = friction ** dt
      for (const [k, min, max] of [
        ['x', b?.left, b?.right],
        ['y', b?.top, b?.bottom],
      ] as const) {
        v[k] *= decay
        const next = place[k] + v[k] * dt
        place[k] = b ? clamp(next, min!, max!) : next
        if (place[k] !== next) v[k] *= -0.5
      }
      writePlacement(this._element, place)
      if (slower(minSpeed)) {
        this._halt!()
        this._settle()
      } else {
        frame = requestAnimationFrame(step)
      }
    }
    let frame = requestAnimationFrame(step)
    this._element.style.willChange = 'transform'
    this._halt = () => {
      cancelAnimationFrame(frame)
      this._halt = undefined
      this._element.style.willChange = ''
    }
    return true
  }

  _toDragEvent(e: InteractionEvent, totalX: number, totalY: number): DragEvent {
    const { delta, velocity } = e.pointers[0]
    const event = Object.assign(this._dragEvent, e)
    event.x = this._place.x
    event.y = this._place.y
    event.dx = delta.x
    event.dy = delta.y
    event.totalX = totalX
    event.totalY = totalY
    event.velocityX = velocity.x
    event.velocityY = velocity.y
    return event
  }

  /** Move the element, stopping any momentum. Keeps its rotation and scale. */
  setPosition(x: number, y: number): void {
    this._halt?.()
    readPlacement(this._element, this._place)
    this._place.x = x
    this._place.y = y
    writePlacement(this._element, this._place)
  }

  getPosition(): Point {
    return { x: this._place.x, y: this._place.y }
  }

  /** Update drag options in place. Safe mid-interaction: they apply from the next move. */
  updateOptions(partial: Partial<DragOptions>): void {
    super.updateOptions(partial)
    Object.assign(this._drag, partial)
    if (('cursorChecker' in partial || 'styleCursor' in partial) && !this._active) {
      if (this._drag.styleCursor === false) this._element.style.cursor = ''
      else this._setCursor('idle')
    }
  }

  destroy(): void {
    const { droppable, aria } = this._drag
    if (this._active && droppable) drops.manager?.onDragCancel(this._element)
    super.destroy()
    this._keys.abort()
    this._space.release()
    this._halt?.()
    this._element.style.cursor = this._element.style.willChange = ''
    if (aria !== false) clearDraggableAttrs(this._element)
  }
}

/** Make an element draggable, given itself or by selector. */
export function draggable(element: HTMLElement | string, options?: DragOptions): Draggable {
  return new Draggable(find(element), options)
}

export default draggable
