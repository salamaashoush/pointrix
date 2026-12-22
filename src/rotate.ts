// Turning an element around a pivot

import { announce, clearHandleAttrs, getMessages, setHandleAttrs } from './aria'
import { clamp, find, inHandle, keyAction, listen, stop } from './dom'
import type { Keys } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { originOf, readPlacement, sizeOf, steady, toScreen, turned, turnOf, writePlacement } from './space'
import type { Placement } from './space'
import type { Point } from './types'

export interface RotateEvent extends InteractionEvent {
  /** Degrees, clockwise. Goes on past 360 when it is turned further. */
  angle: number
  /** Since the start. */
  deltaAngle: number
  /** What it turns around, as shares of its size. */
  pivot: Point
}

export interface RotateOptions extends PointrixOptions {
  /** What turns it: a selector, or an element inside. Default: all of the element. */
  handle?: string | HTMLElement
  /** Stop at multiples of this many degrees. A function can decide by the event, such as only with Shift. */
  snap?: number | ((event: InteractionEvent) => number | undefined)
  /**
   * What it turns around, as shares of its size: `{ x: 0, y: 1 }` is the bottom left corner. It may
   * lie outside. Default: its `transform-origin`, which is the centre unless a style changes it.
   */
  pivot?: Point
  /** What moves the pivot: a selector, or an element inside. It is put where the pivot is, with `left` and `top`. */
  pivotHandle?: string | HTMLElement
  /** How near the pivot has to come to a corner, the middle of a side or the centre to jump there (default 8 pixels). */
  pivotSnap?: number
  /**
   * Arrows on the focused handle turn it, by `step` degrees (default 5), or `largeStep` with Shift (default 45).
   * On the handle of the pivot they move that, by 5% of the size, or 25% with Shift.
   */
  keyboard?: boolean | { step?: number; largeStep?: number; keys?: Keys }
  /** Make the handles focusable, and name their role (default true). */
  aria?: boolean
  /** Show the angle yourself. The element is then not touched. */
  render?: (angle: number, element: HTMLElement, pivot: Point) => void
  onRotateStart?: (event: RotateEvent) => void
  onRotateMove?: (event: RotateEvent) => void
  onRotateEnd?: (event: RotateEvent) => void
  onPivotMove?: (event: RotateEvent) => void
  onPivotEnd?: (event: RotateEvent) => void
}

const DEGREES = 180 / Math.PI
const round = (n: number) => +n.toFixed(3)

/**
 * The angle is written into `transform`, after the position. The `rotate` property would come
 * before it, and swing an element that was moved around the place it was moved from.
 */
export class Rotatable extends Pointrix {
  _rotate: RotateOptions
  _angle: number | undefined
  _from = 0
  /** The position, and as `rest` what follows the angle in `transform`. */
  _place: Placement = { x: 0, y: 0, rest: '' }
  /** Some of the angle comes from the `rotate` property. */
  _outer = false
  _pivot: Point | undefined
  _pivotFrom: Point = { x: 0.5, y: 0.5 }
  /** It is the pivot that moves. */
  _pivoting = false
  _pressed = false
  /** The pivot on screen. */
  _centre: Point = { x: 0, y: 0 }
  /** From the element's own pixels to the screen. */
  _matrix: DOMMatrix | undefined
  /** Where the pointer was last, seen from the centre, and how far it has gone around. */
  _last = 0
  _turned = 0
  /** -1 inside something mirrored. */
  _way = 1
  _was = { transform: '', transformOrigin: '', rotate: '' }
  _unsteady: (() => void) | undefined
  _keys: AbortController
  _handles: HTMLElement[] = []
  _rotateEvent = {} as RotateEvent

  constructor(element: HTMLElement, options: RotateOptions = {}) {
    super(element, options)
    this._rotate = { ...options }
    this.priority = 12
    this._maxPointers = 1
    this._keys = listen(element, { keydown: (e) => this._keyDown(e) })
    this._describe()
    if (options.pivot) this._writePivot(options.pivot)
    this._putPivot()
  }

  _find(handle: string | HTMLElement | undefined): HTMLElement | null {
    return typeof handle === 'string' ? this._element.querySelector(handle) : (handle ?? null)
  }

  _describe(): void {
    for (const el of this._handles) clearHandleAttrs(el)
    const { handle, pivotHandle, aria } = this._rotate
    this._handles = aria === false ? [] : [handle, pivotHandle].map((h) => this._find(h)).filter((h) => h !== null)
    for (const el of this._handles) setHandleAttrs(el, this._element)
  }

  _onPivot(target: EventTarget | null): boolean {
    const { pivotHandle } = this._rotate
    return !!pivotHandle && inHandle(target as Element, this._element, pivotHandle)
  }

  _wants(e: PointerEvent): boolean {
    // Kept from the press, as the first movement may already have left the handle.
    this._pressed = this._onPivot(e.target)
    return this._pressed || inHandle(e.target as Element, this._element, this._rotate.handle)
  }

  _seen(p: Point): number {
    return Math.atan2(p.y - this._centre.y, p.x - this._centre.x) * DEGREES
  }

  /** Split the `transform` into the position, the angle and what is left. */
  _read(): void {
    if (this._rotate.render) return
    const el = this._element
    const place = readPlacement(el, this._place)
    const own = /^ rotate\((\S+)deg\)(.*)/.exec(place.rest)
    let angle = 0
    if (own) {
      angle = +own[1]
      place.rest = own[2]
    } else if (place.rest && globalThis.DOMMatrix) {
      const m = new DOMMatrix(place.rest)
      const mirrored = m.a * m.d < m.b * m.c
      angle = Math.atan2(mirrored ? -m.c : m.b, mirrored ? m.d : m.a) * DEGREES
      const rest = new DOMMatrix().rotate(-angle).multiply(m)
      const { a, b, c, d } = rest
      place.rest = [a - 1, b, c, d - 1].some((n) => Math.abs(n) > 1e-5) ? ` ${rest}` : ''
    }
    // One given with the property becomes a part of ours.
    const { rotate, scale } = getComputedStyle(el)
    const outer = /^\S+deg$/.test(rotate) && !/ /.test(scale) ? parseFloat(rotate) : 0
    if (outer && globalThis.DOMMatrix)
      Object.assign(place, turned(new DOMMatrix(`rotate(${outer}deg)`), place.x, place.y))
    this._outer = !!outer
    this._angle = angle + outer
  }

  _onStart(e: InteractionEvent): void {
    const el = this._element
    const { transform, transformOrigin, rotate } = el.style
    this._was = { transform, transformOrigin, rotate }
    this._pivoting ||= !this._virtual && this._pressed
    if (!this._rotate.render) this._unsteady = steady(el)
    this._read()
    this._from = this.getAngle()
    this._pivotFrom = this.getPivot()
    const { left, top, width, height } = this.getRect()
    const { x, y } = this.getOrigin()
    this._centre = { x: left + width / 2 - x, y: top + height / 2 - y }
    this._way = 1
    this._matrix = undefined
    const size = sizeOf(el)
    if (globalThis.DOMMatrix && size.x) {
      const outer = toScreen(el)
      if (outer.a * outer.d < outer.b * outer.c) this._way = -1
      const m = (this._matrix = outer.multiply(new DOMMatrix(readPlacement(el, { x: 0, y: 0, rest: '' }).rest)))
      // The middle of the box around it is the middle of the element, at any angle.
      const by = turned(m, (this._pivotFrom.x - 0.5) * size.x, (this._pivotFrom.y - 0.5) * size.y)
      this._centre.x += by.x
      this._centre.y += by.y
    }
    this._turned = 0
    this._last = this._seen(e.pointers[0].start)
    if (!this._pivoting) this._rotate.onRotateStart?.(this._toRotateEvent(e))
  }

  _onMove(e: InteractionEvent): void {
    const { snap, pivotSnap = 8, onRotateMove, onPivotMove } = this._rotate
    const { current, total } = e.pointers[0]
    if (this._pivoting) {
      const m = this._matrix
      if (!m) return
      const size = sizeOf(this._element)
      const by = turned(m.inverse(), total.x, total.y)
      let x = this._pivotFrom.x + by.x / size.x
      let y = this._pivotFrom.y + by.y / size.y
      const [nearX, nearY] = [x, y].map((n) => clamp(Math.round(n * 2) / 2, 0, 1))
      const off = turned(m, (x - nearX) * size.x, (y - nearY) * size.y)
      if (Math.hypot(off.x, off.y) <= pivotSnap) [x, y] = [nearX, nearY]
      this.setPivot(x, y)
      onPivotMove?.(this._toRotateEvent(e))
      return
    }
    const now = this._seen(current)
    // The angle wraps at 180 degrees. Summing the steps lets a turn go on past it.
    const step = now - this._last
    this._turned += step > 180 ? step - 360 : step < -180 ? step + 360 : step
    this._last = now
    const by = typeof snap === 'function' ? snap(e) : snap
    const angle = this._from + this._turned * this._way
    this._write(by ? Math.round(angle / by) * by : angle)
    onRotateMove?.(this._toRotateEvent(e))
  }

  _onEnd(e: InteractionEvent, revert: boolean): void {
    const { render, onRotateEnd, onPivotEnd } = this._rotate
    const pivoting = this._pivoting
    this._pivoting = false
    if (revert) {
      this._angle = this._from
      this._pivot = this._pivotFrom
      if (render) this._write(this._from)
      else Object.assign(this._element.style, this._was)
      this._putPivot()
    }
    this._unsteady?.()
    this._unsteady = undefined
    ;(pivoting ? onPivotEnd : onRotateEnd)?.(this._toRotateEvent(e))
  }

  _write(angle: number): void {
    this._angle = angle
    const { _element: el, _place: place } = this
    const { render } = this._rotate
    if (render) {
      render(angle, el, this.getPivot())
      return
    }
    writePlacement(el, { ...place, rest: ` rotate(${round(angle)}deg)${place.rest}` })
    if (this._outer) el.style.rotate = 'none'
  }

  /** Put the handle of the pivot where that is. */
  _putPivot(): void {
    const handle = this._find(this._rotate.pivotHandle)
    if (!handle) return
    const { x, y } = this.getPivot()
    handle.style.left = `${round(x * 100)}%`
    handle.style.top = `${round(y * 100)}%`
  }

  _writePivot({ x, y }: Point): void {
    this._pivot = { x, y }
    if (!this._rotate.render) this._element.style.transformOrigin = `${round(x * 100)}% ${round(y * 100)}%`
  }

  _toRotateEvent(e: InteractionEvent): RotateEvent {
    const event = Object.assign(this._rotateEvent, e)
    event.angle = this.getAngle()
    event.deltaAngle = event.angle - this._from
    event.pivot = this.getPivot()
    return event
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._rotate.aria !== false, handle, onRotateMove, onPivotMove } = this._rotate
    const action = keyboard && keyAction(e, keyboard)
    if (!Array.isArray(action) || this._active || !this._enabled) return
    const pivoting = this._onPivot(e.target)
    if (!pivoting && !(handle && inHandle(e.target as Element, this._element, handle))) return
    stop(e)
    const { step = 5, largeStep = 45 } = keyboard === true ? {} : keyboard || {}
    this._pivoting = pivoting
    if (!this.grab()) {
      this._pivoting = false
      return
    }
    const [x, y] = action
    if (pivoting) {
      const by = e.shiftKey ? 0.25 : 0.05
      this.setPivot(round(this._pivotFrom.x + x * by), round(this._pivotFrom.y + y * by))
      onPivotMove?.(this._toRotateEvent(this._event))
    } else {
      // Right and down go clockwise.
      this._write(this._from + (x + y) * (e.shiftKey ? largeStep : step))
      onRotateMove?.(this._toRotateEvent(this._event))
    }
    this.release()
    const pivot = this.getPivot()
    const { turned: angle, pivoted } = getMessages()
    announce(
      pivoting ? pivoted(Math.round(pivot.x * 100), Math.round(pivot.y * 100)) : angle(Math.round(this.getAngle())),
      this._element,
    )
  }

  getAngle(): number {
    if (this._angle === undefined) this._read()
    return (this._angle ??= 0)
  }

  setAngle(angle: number): void {
    this._read()
    this._write(angle)
  }

  /** What it turns around, as shares of its size. */
  getPivot(): Point {
    return { ...(this._pivot ?? originOf(this._element)) }
  }

  /** Turn around another point from now on. The element stays where it is seen. */
  setPivot(x: number, y: number): void {
    const el = this._element
    const was = this.getPivot()
    const place: Placement = { x: 0, y: 0, rest: '' }
    if (!this._rotate.render) readPlacement(el, place)
    const turn = this._rotate.render ? null : turnOf(el, place.rest)
    this._writePivot({ x, y })
    if (turn) {
      const size = sizeOf(el)
      const by = { x: (x - was.x) * size.x, y: (y - was.y) * size.y }
      const inside = turned(turn.rest, by.x, by.y)
      const outside = turned(turn.undo, by.x, by.y)
      place.x += inside.x - outside.x
      place.y += inside.y - outside.y
      writePlacement(el, place)
    }
    this._putPivot()
  }

  updateOptions(partial: Partial<RotateOptions>): void {
    super.updateOptions(partial)
    const { pivot } = this._rotate
    Object.assign(this._rotate, partial)
    const next = partial.pivot
    // The same one again, as after a render, does not take back what was moved by hand.
    if (next && (next.x !== pivot?.x || next.y !== pivot?.y)) this.setPivot(next.x, next.y)
    if ('handle' in partial || 'aria' in partial || 'pivotHandle' in partial) {
      this._describe()
      this._putPivot()
    }
  }

  destroy(): void {
    super.destroy()
    this._keys.abort()
    this._unsteady?.()
    for (const el of this._handles) clearHandleAttrs(el)
  }
}

/** Make an element turn around a pivot, given itself or by selector. */
export function rotatable(element: HTMLElement | string, options?: RotateOptions): Rotatable {
  return new Rotatable(find(element), options)
}

export default rotatable
