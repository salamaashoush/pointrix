// Multi-touch gesture system for pinch/rotate/pan

import { find, listen } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, Point, PointrixOptions } from './nano'

export interface GestureEvent extends InteractionEvent {
  scale: number
  rotation: number
  distance: number
  angle: number
  center: Point
  deltaScale: number
  deltaAngle: number
}

export interface GestureOptions extends PointrixOptions {
  minPointers?: number
  /**
   * Also report a trackpad pinch, or Ctrl and the wheel, as a gesture. This
   * takes over browser zoom while the pointer is on the element (default false).
   */
  trackpad?: boolean
  onGestureStart?: (event: GestureEvent) => void
  onGestureMove?: (event: GestureEvent) => void
  onGestureEnd?: (event: GestureEvent) => void
}

const RAD_TO_DEG = 180 / Math.PI

/** Pinch wheel events have no end. This long without one means the fingers left. */
const WHEEL_IDLE = 120

export class Gesturable extends Pointrix {
  _gestures: GestureOptions
  _gesturing = false
  _startDistance = 0
  _prevDistance = 0
  _prevAngle = 0
  _wheelTimer: ReturnType<typeof setTimeout> | undefined
  _bound: AbortController
  _g = { center: { x: 0, y: 0 } } as GestureEvent

  constructor(element: HTMLElement, options: GestureOptions = {}) {
    super(element, { ...options, threshold: 0 })
    this._gestures = { ...options }
    this._minPointers = Math.max(2, options.minPointers ?? 2)
    this.priority = 15
    // One finger stays free for a Draggable on the same element until a second arrives.
    this._observer = true
    this._bound = listen(element, { wheel: (e) => this._onWheel(e) }, { passive: false })
  }

  /** Read distance, angle and centre from the first two pointers. */
  _measure(): boolean {
    const [a, b] = this._pointers
    if (!a || !b) return false
    const g = this._g
    const dx = b.current.x - a.current.x
    const dy = b.current.y - a.current.y
    g.distance = Math.hypot(dx, dy)
    g.angle = Math.atan2(dy, dx) * RAD_TO_DEG
    g.center.x = (a.current.x + b.current.x) / 2
    g.center.y = (a.current.y + b.current.y) / 2
    return true
  }

  _begin(e: InteractionEvent): void {
    const g = this._g
    this._gesturing = true
    Object.assign(g, e)
    g.scale = 1
    g.rotation = g.deltaScale = g.deltaAngle = 0
    this._gestures.onGestureStart?.(g)
  }

  _onMove(e: InteractionEvent): void {
    if (!this._measure()) return
    if (!this._gesturing) {
      // The next frame reports the change since the fingers landed. Doing it here
      // would overwrite the start event, which is the same object.
      this._begin(e)
      return
    }
    const g = this._g
    Object.assign(g, e)
    const scale = this._startDistance > 0 ? g.distance / this._startDistance : 1
    g.deltaScale = scale - g.scale
    g.scale = scale
    // The angle wraps at 180 degrees. Summing the steps lets a turn go on past it.
    let turn = g.angle - this._prevAngle
    if (turn > 180) turn -= 360
    else if (turn < -180) turn += 360
    g.deltaAngle = turn
    g.rotation += turn
    this._prevAngle = g.angle
    this._prevDistance = g.distance
    this._gestures.onGestureMove?.(g)
  }

  _onPointer(cancelled = false): void {
    if (this._pointers.length < this._minPointers) this._endGesture(cancelled)
    else if (this._measure()) {
      // Measure from where the fingers landed, so the first movement counts too. When
      // another pair takes over a running gesture, continue its scale instead of jumping.
      const { distance, angle, scale } = this._g
      this._startDistance = this._gesturing && scale > 0 ? distance / scale : distance
      this._prevDistance = distance
      this._prevAngle = angle
    }
  }

  _onEnd(e: InteractionEvent): void {
    this._endGesture(e.cancelled)
  }

  _endGesture(cancelled: boolean): void {
    clearTimeout(this._wheelTimer)
    if (!this._gesturing) return
    this._gesturing = false
    const g = this._g
    g.distance = this._prevDistance
    g.deltaScale = g.deltaAngle = 0
    g.cancelled = cancelled
    this._gestures.onGestureEnd?.(g)
  }

  _onWheel(e: WheelEvent): void {
    if (!this._gestures.trackpad || !e.ctrlKey || !this.enabled || this._active) return
    e.preventDefault()
    clearTimeout(this._wheelTimer)
    this._wheelTimer = setTimeout(() => this._endGesture(false), WHEEL_IDLE)
    const g = this._g
    const origin = this.getOrigin()
    g.center.x = e.clientX - origin.x
    g.center.y = e.clientY - origin.y
    if (!this._gesturing) {
      g.distance = g.angle = 0
      this._begin(this._createEvent(e as unknown as PointerEvent))
      if (!this._gesturing) return
    }
    // Lines and pages instead of pixels: a mouse wheel, which moves in larger steps.
    const pixels = e.deltaMode === 0 ? e.deltaY : e.deltaY * 16
    const scale = g.scale * Math.exp(-Math.max(-50, Math.min(50, pixels)) / 100)
    g.deltaScale = scale - g.scale
    g.scale = scale
    this._gestures.onGestureMove?.(g)
  }

  cancel(revert = false): void {
    super.cancel(revert)
    // A trackpad pinch has no pointers.
    this._endGesture(true)
  }

  /** Update gesture options in place. Safe mid-gesture. */
  updateOptions(partial: Partial<GestureOptions>): void {
    super.updateOptions(partial)
    this._options.threshold = 0
    Object.assign(this._gestures, partial)
    if ('minPointers' in partial) this._minPointers = Math.max(2, partial.minPointers ?? 2)
  }

  destroy(): void {
    this._endGesture(true)
    super.destroy()
    this._bound.abort()
  }
}

/** Recognise pinching and turning on an element, given itself or by selector. */
export function gesturable(element: HTMLElement | string, options?: GestureOptions): Gesturable {
  return new Gesturable(find(element), options)
}

export default gesturable
