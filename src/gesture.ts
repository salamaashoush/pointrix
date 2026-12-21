// Multi-touch gesture system for pinch/rotate/pan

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
  private gestureOptions: GestureOptions
  private gestureActive = false
  private startDistance = 0
  private prevDistance = 0
  private prevAngle = 0
  private wheelTimer: ReturnType<typeof setTimeout> | null = null
  private bound = new AbortController()
  private gesture: GestureEvent = {
    target: null as unknown as HTMLElement,
    pointers: [],
    isPrimary: false,
    originalEvent: null as unknown as PointerEvent,
    cancelled: false,
    input: 'pointer',
    scale: 1,
    rotation: 0,
    distance: 0,
    angle: 0,
    center: { x: 0, y: 0 },
    deltaScale: 0,
    deltaAngle: 0,
  }

  constructor(element: HTMLElement, options: GestureOptions = {}) {
    super(element, { ...options, threshold: 0 })
    this.gestureOptions = { ...options }
    this.minPointers = Math.max(2, options.minPointers ?? 2)
    this.priority = 15
    // One finger stays free for a Draggable on the same element until a second arrives.
    this.observer = true
    element.addEventListener('wheel', this.onWheel, { passive: false, signal: this.bound.signal })
  }

  /** Read distance, angle and centre from the first two pointers. */
  private measure(): boolean {
    const [a, b] = this.pointersCache
    if (!a || !b) return false
    const g = this.gesture
    const dx = b.current.x - a.current.x
    const dy = b.current.y - a.current.y
    g.distance = Math.hypot(dx, dy)
    g.angle = Math.atan2(dy, dx) * RAD_TO_DEG
    g.center.x = (a.current.x + b.current.x) / 2
    g.center.y = (a.current.y + b.current.y) / 2
    return true
  }

  private begin(e: InteractionEvent): void {
    const g = this.gesture
    this.gestureActive = true
    g.target = this.element
    g.pointers = e.pointers
    g.originalEvent = e.originalEvent
    g.cancelled = false
    g.scale = 1
    g.rotation = g.deltaScale = g.deltaAngle = 0
    this.gestureOptions.onGestureStart?.(g)
  }

  /** Measure from where the fingers landed, so the first movement counts too. */
  protected handleStart(): void {
    if (!this.measure()) return
    this.startDistance = this.prevDistance = this.gesture.distance
    this.prevAngle = this.gesture.angle
  }

  protected handleMove(e: InteractionEvent): void {
    if (!this.measure()) return
    if (!this.gestureActive) {
      // The next frame reports the change since the fingers landed. Doing it here
      // would overwrite the start event, which is the same object.
      this.begin(e)
      return
    }
    const g = this.gesture
    g.pointers = e.pointers
    g.originalEvent = e.originalEvent
    const scale = this.startDistance > 0 ? g.distance / this.startDistance : 1
    g.deltaScale = scale - g.scale
    g.scale = scale
    // The angle wraps at 180 degrees. Summing the steps lets a turn go on past it.
    let turn = g.angle - this.prevAngle
    if (turn > 180) turn -= 360
    else if (turn < -180) turn += 360
    g.deltaAngle = turn
    g.rotation += turn
    this.prevAngle = g.angle
    this.prevDistance = g.distance
    this.gestureOptions.onGestureMove?.(g)
  }

  protected handlePointerLoss(): void {
    if (this.pointers.size < this.minPointers) this.endGesture(false)
    else if (this.gestureActive && this.measure()) {
      // Another pair of fingers now leads. Continue from here instead of jumping.
      this.startDistance = this.gesture.scale > 0 ? this.gesture.distance / this.gesture.scale : this.gesture.distance
      this.prevAngle = this.gesture.angle
    }
  }

  protected handleEnd(e: InteractionEvent): void {
    this.endGesture(e.cancelled)
  }

  private endGesture(cancelled: boolean): void {
    if (this.wheelTimer) clearTimeout(this.wheelTimer)
    this.wheelTimer = null
    if (!this.gestureActive) return
    this.gestureActive = false
    const g = this.gesture
    g.distance = this.prevDistance
    g.deltaScale = g.deltaAngle = 0
    g.cancelled = cancelled
    this.gestureOptions.onGestureEnd?.(g)
  }

  private onWheel = (e: WheelEvent): void => {
    if (!this.gestureOptions.trackpad || !e.ctrlKey || !this.enabled || this.isActive) return
    e.preventDefault()
    const g = this.gesture
    const origin = this.getOrigin()
    g.center.x = e.clientX - origin.x
    g.center.y = e.clientY - origin.y
    if (!this.gestureActive) {
      g.distance = g.angle = 0
      this.begin(this.createEvent(e as unknown as PointerEvent))
    }
    // Lines and pages instead of pixels: a mouse wheel, which moves in larger steps.
    const pixels = e.deltaMode === 0 ? e.deltaY : e.deltaY * 16
    const scale = g.scale * Math.exp(-Math.max(-50, Math.min(50, pixels)) / 100)
    g.deltaScale = scale - g.scale
    g.scale = scale
    this.gestureOptions.onGestureMove?.(g)
    if (this.wheelTimer) clearTimeout(this.wheelTimer)
    this.wheelTimer = setTimeout(() => this.endGesture(false), WHEEL_IDLE)
  }

  /** Update gesture options in place. Safe mid-gesture. */
  updateOptions(partial: Partial<GestureOptions>): void {
    super.updateOptions(partial)
    this.options.threshold = 0
    Object.assign(this.gestureOptions, partial)
    if (partial.minPointers !== undefined) this.minPointers = Math.max(2, partial.minPointers)
  }

  destroy(): void {
    this.endGesture(true)
    super.destroy()
    this.bound?.abort()
  }
}

export function gesturable(element: HTMLElement | string, options?: GestureOptions): Gesturable {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element

  if (!el) throw new Error(`Element not found: ${element}`)

  return new Gesturable(el, options)
}

export default gesturable
