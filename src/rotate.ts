// Turning an element around its centre

import { announce, clearHandleAttrs, getMessages, setHandleAttrs } from './aria'
import { find, inHandle, keyAction, listen, stop } from './dom'
import type { Keys } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { toScreen } from './space'
import type { Point } from './types'

export interface RotateEvent extends InteractionEvent {
  /** Degrees, clockwise. Goes on past 360 when it is turned further. */
  angle: number
  /** Since the start. */
  deltaAngle: number
}

export interface RotateOptions extends PointrixOptions {
  /** What turns it: a selector, or an element inside. Default: all of the element. */
  handle?: string | HTMLElement
  /** Stop at multiples of this many degrees. A function can decide by the event, such as only with Shift. */
  snap?: number | ((event: InteractionEvent) => number | undefined)
  /** Arrows on the focused handle turn it, by `step` degrees (default 5), or `largeStep` with Shift (default 45). */
  keyboard?: boolean | { step?: number; largeStep?: number; keys?: Keys }
  /** Make the handle focusable, and name its role (default true). */
  aria?: boolean
  /** Show the angle yourself. The element is then not touched. */
  render?: (angle: number, element: HTMLElement) => void
  onRotateStart?: (event: RotateEvent) => void
  onRotateMove?: (event: RotateEvent) => void
  onRotateEnd?: (event: RotateEvent) => void
}

const DEGREES = 180 / Math.PI

/** It turns with the `rotate` property, so the `transform` that moves the element is left alone. */
export class Rotatable extends Pointrix {
  _rotate: RotateOptions
  _angle: number | undefined
  _from = 0
  _centre: Point = { x: 0, y: 0 }
  /** Where the pointer was last, seen from the centre, and how far it has gone around. */
  _last = 0
  _turned = 0
  /** -1 inside something mirrored. */
  _way = 1
  _keys: AbortController
  _handle: HTMLElement | null = null
  _rotateEvent = {} as RotateEvent

  constructor(element: HTMLElement, options: RotateOptions = {}) {
    super(element, options)
    this._rotate = { ...options }
    this.priority = 12
    this._maxPointers = 1
    this._keys = listen(element, { keydown: (e) => this._keyDown(e) })
    this._describe()
  }

  _describe(): void {
    if (this._handle) clearHandleAttrs(this._handle)
    const { handle, aria } = this._rotate
    this._handle =
      aria === false ? null : typeof handle === 'string' ? this._element.querySelector(handle) : (handle ?? null)
    if (this._handle) setHandleAttrs(this._handle, this._element)
  }

  _wants(e: PointerEvent): boolean {
    return inHandle(e.target as Element, this._element, this._rotate.handle)
  }

  _seen(p: Point): number {
    return Math.atan2(p.y - this._centre.y, p.x - this._centre.x) * DEGREES
  }

  _onStart(e: InteractionEvent): void {
    const { left, top, width, height } = this.getRect()
    const { x, y } = this.getOrigin()
    this._centre = { x: left + width / 2 - x, y: top + height / 2 - y }
    this._from = this.getAngle()
    this._turned = 0
    this._last = this._seen(e.pointers[0].start)
    const parent = this._element.parentElement
    const m =
      globalThis.DOMMatrix && parent && toScreen(parent).multiply(new DOMMatrix(getComputedStyle(parent).transform))
    this._way = m && m.a * m.d < m.b * m.c ? -1 : 1
    this._rotate.onRotateStart?.(this._toRotateEvent(e))
  }

  _onMove(e: InteractionEvent): void {
    const now = this._seen(e.pointers[0].current)
    // The angle wraps at 180 degrees. Summing the steps lets a turn go on past it.
    const step = now - this._last
    this._turned += step > 180 ? step - 360 : step < -180 ? step + 360 : step
    this._last = now
    const { snap, onRotateMove } = this._rotate
    const by = typeof snap === 'function' ? snap(e) : snap
    const angle = this._from + this._turned * this._way
    this._write(by ? Math.round(angle / by) * by : angle)
    onRotateMove?.(this._toRotateEvent(e))
  }

  _onEnd(e: InteractionEvent, revert: boolean): void {
    if (revert) this._write(this._from)
    this._rotate.onRotateEnd?.(this._toRotateEvent(e))
  }

  _write(angle: number): void {
    this._angle = angle
    const { render } = this._rotate
    if (render) render(angle, this._element)
    else this._element.style.rotate = `${+angle.toFixed(3)}deg`
  }

  _toRotateEvent(e: InteractionEvent): RotateEvent {
    const event = Object.assign(this._rotateEvent, e)
    event.angle = this.getAngle()
    event.deltaAngle = event.angle - this._from
    return event
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._rotate.aria !== false, handle } = this._rotate
    const action = keyboard && handle && keyAction(e, keyboard)
    if (!Array.isArray(action) || this._active || !this._enabled) return
    if (!inHandle(e.target as Element, this._element, handle)) return
    stop(e)
    const { step = 5, largeStep = 45 } = keyboard === true ? {} : keyboard || {}
    if (!this.grab()) return
    // Right and down go clockwise.
    this._write(this._from + (action[0] + action[1]) * (e.shiftKey ? largeStep : step))
    this._rotate.onRotateMove?.(this._toRotateEvent(this._event))
    this.release()
    announce(getMessages().turned(Math.round(this.getAngle())), this._element)
  }

  getAngle(): number {
    return (this._angle ??= this._rotate.render ? 0 : parseFloat(getComputedStyle(this._element).rotate) || 0)
  }

  setAngle(angle: number): void {
    this._write(angle)
  }

  updateOptions(partial: Partial<RotateOptions>): void {
    super.updateOptions(partial)
    Object.assign(this._rotate, partial)
    if ('handle' in partial || 'aria' in partial) this._describe()
  }

  destroy(): void {
    super.destroy()
    this._keys.abort()
    if (this._handle) clearHandleAttrs(this._handle)
  }
}

/** Make an element turn around its centre, given itself or by selector. */
export function rotatable(element: HTMLElement | string, options?: RotateOptions): Rotatable {
  return new Rotatable(find(element), options)
}

export default rotatable
