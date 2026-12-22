// Dragging things that are drawn: on a canvas, with WebGL, or anywhere else without elements

import { find, listen } from './dom'
import { Draggable } from './drag'
import type { DragEvent, DragOptions } from './drag'
import { Space, toScreen, turned } from './space'
import type { Placement } from './space'
import type { Point } from './types'
import { runModifiers } from './types'

/** The numbers of a `DOMMatrix`, which can be passed as it is. */
export interface Camera {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

type Kept = 'axis' | 'grid' | 'momentum' | 'modifiers' | 'cursorChecker' | 'styleCursor' | 'signal'
type Pointer = 'threshold' | 'holdDelay' | 'touchAction' | 'mouseButtons' | 'preventScroll' | 'onTap' | 'onDoubleTap'

export interface CanvasDragEvent<T> extends DragEvent {
  object: T
}

export interface CanvasDragOptions<T extends Point> extends Pick<DragOptions, Kept | Pointer> {
  /** What is at a point, in your own coordinates. Null leaves the pointer to others, such as a `viewport`. */
  pick: (point: Point, event: PointerEvent) => T | null | undefined
  /** Put it there, and draw. Momentum comes through here too. */
  render: (position: Point, object: T) => void
  /** From your coordinates to pixels of the canvas. Called when something is pressed. Default: they are the same. */
  camera?: () => Camera
  /** Where a position has to stay, in your coordinates. */
  bounds?: { left?: number; top?: number; right?: number; bottom?: number }
  onDragStart?: (event: CanvasDragEvent<T>) => void
  onDragMove?: (event: CanvasDragEvent<T>) => void
  onDragEnd?: (event: CanvasDragEvent<T>) => void
  onDragSettle?: (position: Point, object: T) => void
}

const PLAIN: Camera = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }

/** A space with a camera between the canvas and what is drawn. */
class Seen extends Space {
  _camera = () => PLAIN
  /** What the page itself does to the canvas. */
  _page = { a: 1, b: 0, c: 0, d: 1 }
  _now!: Camera

  capture(el: HTMLElement, place: Placement, onScroll?: () => void): void {
    super.capture(el, place, onScroll, null)
    // Its own transform too, which for an element that moves is not between the two.
    const own = globalThis.DOMMatrix && new DOMMatrix(getComputedStyle(el).transform)
    const p = own ? toScreen(el).multiply(own) : { a: 1, b: 0, c: 0, d: 1 }
    const { a, b, c, d } = (this._page = { a: p.a, b: p.b, c: p.c, d: p.d })
    const m = (this._now = this._camera())
    this._a = a * m.a + c * m.b
    this._b = b * m.a + d * m.b
    this._c = a * m.c + c * m.d
    this._d = b * m.c + d * m.d
    this.scaleX = Math.hypot(this._a, this._b)
    this.scaleY = Math.hypot(this._c, this._d)
  }

  toLocal(dx: number, dy: number): Point {
    // Scrolling is in pixels of the canvas.
    const { x, y } = turned(this._page as DOMMatrix, this._scrolled.x, this._scrolled.y)
    return this._invert(dx + x, dy + y)
  }
}

export class CanvasDrag<T extends Point = Point> extends Draggable {
  /** What is dragged, or was last. */
  object: T | null = null
  _aimed: T | null = null
  _canvas: CanvasDragOptions<T>
  _hover: AbortController
  _hovered: number | undefined
  _moved_to!: PointerEvent

  constructor(canvas: HTMLElement, options: CanvasDragOptions<T>) {
    const tell = (name: 'onDragStart' | 'onDragMove' | 'onDragEnd') => (e: DragEvent) =>
      this._canvas[name]?.(Object.assign(e, { object: this.object! }))
    super(canvas, {
      ...options,
      bounds: undefined,
      aria: false,
      keyboard: false,
      render: (p) => this._canvas.render(p, this.object!),
      onDragStart: tell('onDragStart'),
      onDragMove: tell('onDragMove'),
      onDragEnd: tell('onDragEnd'),
      onDragSettle: (p) => this._canvas.onDragSettle?.(p, this.object!),
    })
    this._canvas = { ...options }
    const space = new Seen()
    space._camera = () => this._canvas.camera?.() ?? PLAIN
    this._space = space
    this._setCursor('idle')
    this._hover = listen(canvas, {
      pointermove: (e) => {
        if (e.buttons || this._active) return
        // Looking through everything that is drawn can take long, and a mouse can move many times a frame.
        this._hovered ??= requestAnimationFrame(() => {
          this._hovered = undefined
          if (!this._active) this._setCursor(this._at(this._moved_to) ? 'grab' : 'idle')
        })
        this._moved_to = e
      },
    })
  }

  _at(e: PointerEvent): T | null {
    return this._canvas.pick(this.toObjects(e.clientX, e.clientY), e) ?? null
  }

  /** Which point of your coordinates is at a point of the window. */
  toObjects(x: number, y: number): Point {
    const el = this._element
    const r = el.getBoundingClientRect()
    const m = this._canvas.camera?.() ?? PLAIN
    const px = ((x - r.left) * (el.offsetWidth || r.width)) / (r.width || 1) - el.clientLeft - m.e
    const py = ((y - r.top) * (el.offsetHeight || r.height)) / (r.height || 1) - el.clientTop - m.f
    const det = m.a * m.d - m.b * m.c
    return { x: (m.d * px - m.c * py) / det, y: (m.a * py - m.b * px) / det }
  }

  /** Pick an object up without a pointer, for keys on whatever has your focus. */
  grab(object?: T): boolean {
    if (this._pointers.length) return false
    this._aimed = object ?? this.object
    return !!this._aimed && super.grab()
  }

  _setCursor(action: 'idle' | 'grab' | 'grabbing'): void {
    // The first call comes before our own fields are there.
    const { styleCursor, cursorChecker } = this._drag
    if (styleCursor !== false) this._element.style.cursor = cursorChecker?.(action) ?? (action === 'idle' ? '' : action)
  }

  _wants(e: PointerEvent): boolean {
    // One is on its way already, perhaps only waiting for its hold.
    if (this._pointers.length) return true
    this._aimed = this._at(e)
    return !!this._aimed
  }

  startFromEvent(e: PointerEvent): void {
    if (!this._pointers.length && this._wants(e)) super.startFromEvent(e)
  }

  _read(): void {
    this.object = this._aimed ?? this.object
    const { x, y } = this.object!
    this._place = { x, y, rest: '' }
  }

  _findBounds(): ReturnType<Draggable['_findBounds']> {
    const { bounds: b } = this._canvas
    return b && { left: b.left ?? -1e9, top: b.top ?? -1e9, right: b.right ?? 1e9, bottom: b.bottom ?? 1e9 }
  }

  _startModifiers(): void {
    const { modifiers } = this._drag
    if (!modifiers?.length) return
    const { width = 0, height = 0 } = this.object as { width?: number; height?: number }
    const c = this._fillContext(undefined, 0, 0, null)
    const { scaleX, scaleY } = this._space
    Object.assign(c, {
      element: this._element,
      startPosition: { x: this._place.x, y: this._place.y },
      size: { width, height },
      scale: { x: scaleX, y: scaleY },
    })
    runModifiers(modifiers, 'onStart', c)
  }

  getPosition(): Point {
    return { x: this._place.x, y: this._place.y }
  }

  /** Update options in place. Safe during a drag: `bounds` and `camera` count from the next one. */
  updateOptions(partial: Partial<CanvasDragOptions<T>> | Partial<DragOptions>): void {
    Object.assign(this._canvas, partial)
    // The rest is wired to us, and reads what is current.
    const own = /^(pick|render|camera|bounds|on(Drag.*))$/
    super.updateOptions(Object.fromEntries(Object.entries(partial).filter(([k]) => !own.test(k))))
  }

  destroy(): void {
    super.destroy()
    this._hover.abort()
    if (this._hovered) cancelAnimationFrame(this._hovered)
  }
}

/** Drag what is drawn on a canvas, given itself or by selector. */
export function canvasDrag<T extends Point>(
  canvas: HTMLElement | string,
  options: CanvasDragOptions<T>,
): CanvasDrag<T> {
  return new CanvasDrag(find(canvas), options)
}

export default canvasDrag
