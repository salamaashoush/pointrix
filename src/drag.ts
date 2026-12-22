// Dragging: axis, bounds, grid, momentum, modifiers, keyboard and drop zones

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext, Point } from './types'
import { applyModifiers, prefersReducedMotion, runModifiers } from './types'
import { clamp, find, inHandle, isGrip, keyAction, listen, mark, safely, stop } from './dom'
import type { Keys } from './dom'
import { Space, readPlacement, readWritten, steady, writePlacement } from './space'
import type { Placement } from './space'
import { coast } from './coast'
import type { Momentum } from './coast'
import { drops } from './drops'
import type { Overlay, Preview } from './overlay'
import type { Guest, Visit } from './lists'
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
  /** Start only when the first movement goes along this axis. Anything else is left to the page, or to a list around it. */
  startAxis?: 'x' | 'y'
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
  momentum?: boolean | Momentum
  modifiers?: Modifier[]
  /** Take part in drop zones (default false). */
  droppable?: boolean
  /**
   * Can be dropped into lists. Pass `lists('name')` from `pointrix/lists`, with
   * the `group` of the lists. The element stays, and the list gets a copy, or
   * with `updateDOM: false` only the `onAdd` event.
   */
  into?: Visit
  /** Anything that drop zones and lists should know about this element. */
  data?: unknown
  /** Class on the element while it is dragged. */
  dragClass?: string
  /**
   * Drag a copy in the top layer, where nothing clips it, and leave the
   * element where it is. Pass `overlay()` from `pointrix/overlay`.
   */
  overlay?: Overlay
  /**
   * Show the position yourself, on a canvas or with other styles. The element
   * is then not moved, and this runs for every change, momentum included.
   */
  render?: (position: Point, element: HTMLElement) => void
  cursorChecker?: (action: 'idle' | 'grab' | 'grabbing') => string
  onDragStart?: (event: DragEvent) => void
  onDragMove?: (event: DragEvent) => void
  onDragEnd?: (event: DragEvent) => void
  /** The element came to rest: right after onDragEnd, or once momentum or a snap-back finishes. */
  onDragSettle?: (position: Point) => void
  /**
   * Keyboard dragging: Space or Enter picks up and drops, arrows move, Shift
   * moves further, Escape puts back. On by default unless `aria` is false.
   * `step` is in pixels (default 10, or one `grid` cell). `keys` replaces the
   * keys, as in `{ w: 'up', x: 'toggle' }`.
   */
  keyboard?: boolean | { step?: number; largeStep?: number; keys?: Keys }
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
  /** The drop zone it is over, as of the last frame. In `onDragEnd`, the one that took the drop. */
  over: HTMLElement | null
}

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export class Draggable extends Pointrix {
  _drag: DragOptions
  /** Not a number until something needs it: the page, or an instance before this one, may have moved the element. */
  _place: Placement = { x: NaN, y: NaN, rest: '' }
  _from: Point = { x: 0, y: 0 }
  _space = new Space()
  _bounds: Bounds | undefined
  _axis: DragOptions['axis']
  /** Ends whatever moves the element after release: momentum or a snap-back. */
  _halt: (() => void) | undefined
  _keys: AbortController
  _preview: Preview | undefined
  _guest: Guest | undefined
  _over: HTMLElement | null = null
  _context = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    delta: { x: 0, y: 0 },
    size: { width: 0, height: 0 },
    again: () => this._invalidate(),
    onScroll: () => {
      this._space.follow()
      // What is under the pointer may have moved even if the element did not.
      this._invalidate()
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
    // Nothing of ours is there yet, and what others gave it stays.
    if (options.aria !== false) this._describe()
    this._keys = listen(element, { keydown: (e) => this._keyDown(e), blur: () => this.release() })
  }

  _describe(): void {
    const { aria, keyboard, handle } = this._drag
    const el = this._element
    if (aria === false) clearDraggableAttrs(el)
    else setDraggableAttrs(el, keyboard !== false && isGrip(el, el, handle))
  }

  _setCursor(action: 'idle' | 'grab' | 'grabbing'): void {
    const { styleCursor, cursorChecker } = this._drag
    if (styleCursor === false) return
    this._element.style.cursor = cursorChecker ? cursorChecker(action) : action === 'grabbing' ? action : 'grab'
  }

  _heads(dx: number, dy: number): boolean {
    const { startAxis } = this._drag
    return !startAxis || (startAxis === 'x' ? Math.abs(dx) >= Math.abs(dy) : Math.abs(dy) >= Math.abs(dx))
  }

  /** Read where the element is. With `render` only we know that. */
  _read(): void {
    if (!this._drag.render) readPlacement(this._element, this._place)
    else if (Number.isNaN(this._place.x)) this._place = { x: 0, y: 0, rest: '' }
  }

  _write(): void {
    const { _place: place, _preview: preview, _from: from } = this
    if (preview) {
      const { x, y } = this._space.toScreen(place.x - from.x, place.y - from.y)
      preview.move(x, y)
    } else if (this._drag.render) this._drag.render({ x: place.x, y: place.y }, this._element)
    else writePlacement(this._element, place)
  }

  _visibleRect = (): DOMRect => this._preview?.element.getBoundingClientRect() ?? this.getRect()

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
    const action = keyboard && keyAction(e, keyboard)
    if (!action) return

    if (action === 'toggle') {
      if (this._virtual) {
        stop(e)
        if (!e.repeat) this.release()
      } else if (isGrip(e.target as Element, this._element, handle)) {
        stop(e)
        if (e.repeat) return
        this._halt?.()
        this.grab()
      }
    } else if (this._virtual) {
      stop(e)
      if (action === 'cancel') {
        this.cancel(true)
        return
      }
      const { step = 10, largeStep = step * 5 } = keyboard === true ? {} : keyboard
      const distance = e.shiftKey ? largeStep : step
      const dx = action[0] * Math.max(distance, grid?.x ?? 0) * this._space.scaleX
      const dy = action[1] * Math.max(distance, grid?.y ?? 0) * this._space.scaleY
      const { x, y } = this._place
      this.moveBy(dx, dy)
      // Held back by bounds: undo, or the way back would need the same number of presses.
      if (this._place.x === x && this._place.y === y) this.moveBy(-dx, -dy)
      ;(this._preview?.element ?? this._element).scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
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
    const { x, y } = this._place
    const space = this._space
    const { scaleX, scaleY, _a, _b, _c, _d } = space
    // Mirrored, or turned by a right angle, another side of the region limits each axis.
    const square = Math.abs(_a * _b) + Math.abs(_c * _d) < 1e-6
    // Finite, because a matrix turns infinity times zero into NaN.
    const far = 1e9
    const reach = (toX = far, toY = far, fromX: number, fromY: number) => {
      const dx = clamp(toX, -far, far) - fromX
      const dy = clamp(toY, -far, far) - fromY
      return square ? space._invert(dx, dy) : { x: dx / scaleX, y: dy / scaleY }
    }
    const p = reach(region.left ?? -far, region.top ?? -far, rect.left, rect.top)
    const q = reach(region.right, region.bottom, rect.right, rect.bottom)
    // An element larger than its region pans across it, so the limits swap.
    return {
      left: x + Math.min(p.x, q.x),
      right: x + Math.max(p.x, q.x),
      top: y + Math.min(p.y, q.y),
      bottom: y + Math.max(p.y, q.y),
    }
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

  _startModifiers(): void {
    const { modifiers } = this._drag
    if (!modifiers?.length) return
    const { width, height } = this.getRect()
    const { scaleX, scaleY } = this._space
    const c = this._fillContext(undefined, 0, 0, null)
    c.element = this._element
    c.startPosition = this.getPosition()
    c.size = { width: width / scaleX, height: height / scaleY }
    c.scale = { x: scaleX, y: scaleY }
    runModifiers(modifiers, 'onStart', c)
  }

  _onStart(e: InteractionEvent): void {
    const el = this._element
    const { aria, onDragStart, droppable, axis, render, overlay, into, data, dragClass } = this._drag
    const said = aria !== false && !this._quiet
    if (said) {
      setDraggingAttrs(el, true)
      announce(getMessages().dragPickedUp, el)
    }

    this._halt?.()
    this._axis = axis
    // Always from the DOM: a Resizable or the page's own code may have moved the element.
    this._read()
    const { x, y } = this._place
    this._from = { x, y }
    this._over = null
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._drag.rectChecker)
      this._space.capture(
        el,
        this._place,
        this._virtual ? undefined : () => this._invalidate(),
        render || overlay ? null : () => ({ x: this._place.x - x, y: this._place.y - y }),
      )
    if (overlay && !this._quiet) this._preview = overlay(el, this._space.turn + this._place.rest)
    mark(el, dragClass, true)
    this._setCursor('grabbing')
    if (!render && !overlay) el.style.willChange = 'transform'
    this._bounds = this._findBounds()
    this._context.event = e

    this._startModifiers()
    onDragStart?.(this._toDragEvent(e, 0, 0))
    const onMoved = () => this._invalidate()
    if (droppable && this._active)
      drops.manager?.onDragStart(el, { data, aria: said, onMoved, start: this._onScreen(e.pointers[0].start) })
    if (this._active) this._guest = into?.(el, data)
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
      this._context.event = e
      const { position } = applyModifiers(modifiers, this._fillContext(velocity, delta.x, delta.y, pointer))
      place.x = position.x
      place.y = position.y
    }
    this._write()

    const event = this._toDragEvent(e, axis === 'y' ? 0 : total.x, axis === 'x' ? 0 : total.y)
    onDragMove?.(event)
    if (!this._active) return
    const list = this._guest?.move(this._onScreen(current))
    if (!droppable || !this._active) return
    drops.manager?.onDragMove(this._element, this._onScreen(current), event, this._visibleRect, list)
    this._over = drops.manager?.zoneOf(this._element)?.element ?? null
  }

  /** Undo the origin, which zones and lists know nothing of. */
  _onScreen(p: Point): Point {
    if (!this._drag.origin) return p
    const { x, y } = this.getOrigin()
    return { x: p.x + x, y: p.y + y }
  }

  _onEnd(e: InteractionEvent, revert: boolean): void {
    const el = this._element
    const { aria, modifiers, droppable, momentum, onDragEnd, dragClass } = this._drag
    const { _place: place, _from: from } = this
    const { velocity, current } = e.pointers[0]
    const { cancelled } = e
    const { _axis: axis, _bounds: b } = this
    // As positions are: in local pixels, and not along a locked axis.
    const v = this._space._invert(velocity.x, velocity.y)
    if (axis === 'y') v.x = 0
    if (axis === 'x') v.y = 0
    this._space.release()
    this._setCursor('grab')
    el.style.willChange = ''
    mark(el, dragClass, false)
    if (aria !== false && !this._quiet) {
      setDraggingAttrs(el, false)
      announce(getMessages()[cancelled ? 'dragCancelled' : 'dragDropped'], el)
    }

    const { x, y } = place
    const event = this._toDragEvent(e, x - from.x, y - from.y)
    if (modifiers?.length) {
      const c = this._fillContext(v, x - from.x, y - from.y, null)
      c.reverted = revert
      c.event = e
      runModifiers(modifiers, 'onEnd', c)
      if (!cancelled) {
        const { position } = c
        place.x = b && position.x !== x ? clamp(position.x, b.left, b.right) : position.x
        place.y = b && position.y !== y ? clamp(position.y, b.top, b.bottom) : position.y
      }
    }
    if (revert) Object.assign(place, from)
    event.x = place.x
    event.y = place.y

    const { _guest: guest, _preview: preview } = this
    this._guest = this._preview = undefined
    const at = this._onScreen(current)
    const rect = preview?.element.getBoundingClientRect()
    const list = guest?.end(cancelled ? null : at)
    if (droppable && !cancelled)
      this._over = drops.manager?.onDragEnd(el, at, event, () => rect ?? this.getRect(), list?.container) ?? null
    else {
      drops.manager?.onDragCancel(el)
      this._over = null
    }
    event.over = this._over

    let resting = true
    if (preview) {
      // The element never left. Only its copy has somewhere to go, unless a zone took it.
      Object.assign(place, from)
      resting = false
    } else if (list && !this._destroyed) {
      Object.assign(place, from)
      this._write()
    } else if (this._destroyed) resting = false
    else if (place.x !== x || place.y !== y) resting = !this._glide()
    else if (momentum && !cancelled && e.input === 'pointer') resting = !this._throw(v)
    safely(() => onDragEnd?.(event))
    const landing = this._destroyed ? null : (list?.item ?? (this._over ? null : el))
    preview?.end(landing, () => this._destroyed || this._active || this._settle())
    if (resting && !this._destroyed) this._settle()
  }

  _settle(): void {
    this._drag.onDragSettle?.(this.getPosition())
  }

  /** Move to the current placement with a transition. Returns false if motion is unwanted. */
  _glide(): boolean {
    const el = this._element
    const animate = !prefersReducedMotion() && !this._drag.render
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
    this._write()
    return animate
  }

  /** Keep moving with the speed of the release. Returns false if it was too slow for that. */
  _throw(v: Point): boolean {
    const { momentum, render } = this._drag
    const { _place: place, _bounds: b, _element: el } = this
    const end = coast(
      v,
      momentum,
      (dt) => {
        for (const [k, min, max] of [
          ['x', b?.left, b?.right],
          ['y', b?.top, b?.bottom],
        ] as const) {
          const next = place[k] + v[k] * dt
          place[k] = b ? clamp(next, min!, max!) : next
          if (place[k] !== next) v[k] *= -0.5
        }
        this._write()
      },
      () => {
        this._halt!()
        this._settle()
      },
    )
    if (!end) return false
    if (!render) el.style.willChange = 'transform'
    const unsteady = render ? undefined : steady(el)
    this._halt = () => {
      end()
      unsteady?.()
      this._halt = undefined
      el.style.willChange = ''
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
    event.over = this._over
    return event
  }

  /** Move the element, stopping any momentum. Keeps its rotation and scale. */
  setPosition(x: number, y: number): void {
    this._halt?.()
    this._read()
    this._place.x = x
    this._place.y = y
    this._write()
  }

  getPosition(): Point {
    if (Number.isNaN(this._place.x)) this._read()
    // Resizing or turning may have moved it since.
    else if (!this._active && !this._halt && !this._drag.render) readWritten(this._element, this._place)
    return { x: this._place.x, y: this._place.y }
  }

  /** Update drag options in place. Safe mid-interaction: they apply from the next move, `bounds` from the next drag. */
  updateOptions(partial: Partial<DragOptions>): void {
    super.updateOptions(partial)
    const { modifiers } = this._drag
    Object.assign(this._drag, partial)
    // Some run on their own, such as autoScroll, and would never stop.
    if (this._active && this._drag.modifiers !== modifiers) {
      runModifiers(modifiers, 'onEnd', this._context)
      this._startModifiers()
      this._invalidate()
    }
    if (('cursorChecker' in partial || 'styleCursor' in partial) && !this._active) {
      if (this._drag.styleCursor === false) this._element.style.cursor = ''
      else this._setCursor('idle')
    }
    if ('aria' in partial) this._describe()
  }

  destroy(): void {
    const { aria, modifiers, dragClass } = this._drag
    if (this._active) {
      runModifiers(modifiers, 'onEnd', this._context)
      drops.manager?.onDragCancel(this._element)
      this._guest?.end(null)
      this._preview?.end(null)
      mark(this._element, dragClass, false)
    }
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
