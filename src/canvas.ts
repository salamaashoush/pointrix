// Dragging things that are drawn: on a canvas, with WebGL, or anywhere else without elements

import { find, keyAction, listen, stop } from './dom'
import { Draggable } from './drag'
import type { DragEvent, DragOptions } from './drag'
import { PLAIN, Scene, toDrawing } from './scene'
import type { Camera } from './scene'
import { Space, toScreen, turned } from './space'
import type { Placement } from './space'
import type { Point } from './types'
import { runModifiers } from './types'

type Kept = 'axis' | 'grid' | 'momentum' | 'modifiers' | 'cursorChecker' | 'styleCursor' | 'signal'
type Pointer = 'threshold' | 'holdDelay' | 'touchAction' | 'mouseButtons' | 'preventScroll' | 'onTap' | 'onDoubleTap'

export interface CanvasDragEvent<T> extends DragEvent {
  object: T
}

/** With a `Scene`, which knows what is where already. */
export type SceneDragOptions<T> = Omit<CanvasDragOptions<T & Point>, 'pick' | 'place' | 'camera' | OwnEvents> & {
  onDragStart?: (event: CanvasDragEvent<T>) => void
  onDragMove?: (event: CanvasDragEvent<T>) => void
  onDragEnd?: (event: CanvasDragEvent<T>) => void
  onDragSettle?: (position: Point, object: T) => void
  /**
   * What an object is called. Each then has a button inside the canvas, which does not show but takes the focus:
   * arrow keys move the object, further with Shift, and screen readers find it.
   */
  label?: (object: T) => string
  /** An object got the focus, or null when that has left. Draw something around it. */
  onFocus?: (object: T | null) => void
}
type OwnEvents = 'onDragStart' | 'onDragMove' | 'onDragEnd' | 'onDragSettle'

export interface CanvasDragOptions<T extends Point> extends Pick<DragOptions, Kept | Pointer> {
  /** What is at a point, in your own coordinates. Null leaves the pointer to others, such as a `viewport`. */
  pick: (point: Point, event: PointerEvent) => T | null | undefined
  /** Its new position, to write down. Then draw, best with `nextPaint(draw)`. Momentum comes through here too. */
  place: (position: Point, object: T) => void
  /** From your coordinates to pixels of the canvas. Called when something is pressed. Default: they are the same. */
  camera?: () => Camera
  /** Where a position has to stay, in your coordinates. */
  bounds?: { left?: number; top?: number; right?: number; bottom?: number }
  onDragStart?: (event: CanvasDragEvent<T>) => void
  onDragMove?: (event: CanvasDragEvent<T>) => void
  onDragEnd?: (event: CanvasDragEvent<T>) => void
  onDragSettle?: (position: Point, object: T) => void
}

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
  /** Where the objects are, if someone keeps that. */
  _scene: Scene<T> | undefined
  _buttons = new Map<T, HTMLButtonElement>()

  constructor(on: HTMLElement | Scene<T>, own: CanvasDragOptions<T> | SceneDragOptions<T>) {
    const from = on instanceof Scene ? on : undefined
    const canvas = from?.element ?? (on as HTMLElement)
    const options = (
      from
        ? {
            ...own,
            pick: (_: Point, e: PointerEvent) => from.at(e.clientX, e.clientY),
            place: (p: Point, object: T) => from.place(object, p),
            camera: () => from.camera,
          }
        : own
    ) as CanvasDragOptions<T>
    const tell = (name: 'onDragStart' | 'onDragMove' | 'onDragEnd') => (e: DragEvent) =>
      this._canvas[name]?.(Object.assign(e, { object: this.object! }))
    super(canvas, {
      ...options,
      bounds: undefined,
      aria: false,
      keyboard: false,
      render: (p) => this._canvas.place(p, this.object!),
      onDragStart: tell('onDragStart'),
      onDragMove: tell('onDragMove'),
      onDragEnd: tell('onDragEnd'),
      onDragSettle: (p) => this._canvas.onDragSettle?.(p, this.object!),
    })
    this._canvas = { ...options }
    this._scene = from
    const space = new Seen()
    space._camera = () => this._canvas.camera?.() ?? PLAIN
    this._space = space
    this._setCursor('idle')
    if (from && (own as SceneDragOptions<T>).label) {
      from._watching.add(this._name)
      this._name()
    }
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

  /** Keep a button for every object, in drawing order. */
  _name = (): void => {
    const { label, onFocus } = this._canvas as unknown as SceneDragOptions<T>
    const objects = this._scene!.objects
    for (const [object, button] of this._buttons) {
      if (objects.includes(object)) continue
      button.remove()
      this._buttons.delete(object)
    }
    let last: Element | null = null
    for (const object of objects) {
      let button = this._buttons.get(object)
      if (!button) {
        button = this._element.ownerDocument.createElement('button')
        button.type = 'button'
        button.addEventListener('focus', () => onFocus?.(object))
        button.addEventListener('blur', () => onFocus?.(null))
        button.addEventListener('keydown', (e) => this._nudge(e, object))
        this._buttons.set(object, button)
      }
      const name = label!(object)
      if (button.textContent !== name) button.textContent = name
      // Only what is out of place is moved, as that takes the focus away.
      const next: Element | null = last ? last.nextElementSibling : this._element.firstElementChild
      if (next !== button) this._element.insertBefore(button, next)
      last = button
    }
  }

  _nudge(e: KeyboardEvent, object: T): void {
    const step = keyAction(e, true)
    if (!Array.isArray(step) || !this.grab(object)) return
    stop(e)
    const { grid } = this._drag
    const far = e.shiftKey ? 50 : 10
    this.moveBy(
      step[0] * Math.max(far, grid?.x ?? 0) * this._space.scaleX,
      step[1] * Math.max(far, grid?.y ?? 0) * this._space.scaleY,
    )
    this.release()
  }

  _at(e: PointerEvent): T | null {
    return this._canvas.pick(this.toObjects(e.clientX, e.clientY), e) ?? null
  }

  /** Which point of your coordinates is at a point of the window. */
  toObjects(x: number, y: number): Point {
    return toDrawing(this._element, this._canvas.camera?.() ?? PLAIN, x, y)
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
    const { x, y } = this._scene?.box(this.object!) ?? this.object!
    this._place = { x, y, rest: '' }
  }

  _findBounds(): ReturnType<Draggable['_findBounds']> {
    const { bounds: b } = this._canvas
    return b && { left: b.left ?? -1e9, top: b.top ?? -1e9, right: b.right ?? 1e9, bottom: b.bottom ?? 1e9 }
  }

  _startModifiers(): void {
    const { modifiers } = this._drag
    if (!modifiers?.length) return
    const object = this.object!
    const held = this._scene
    const { width = 0, height = 0 } = (held?.box(object) ?? object) as { width?: number; height?: number }
    const c = this._fillContext(undefined, 0, 0, null)
    const { scaleX, scaleY } = this._space
    Object.assign(c, {
      element: this._element,
      rect: held ? () => held.rect(object) : undefined,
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
    const own = /^(pick|place|camera|bounds|on(Drag.*))$/
    super.updateOptions(Object.fromEntries(Object.entries(partial).filter(([k]) => !own.test(k))))
  }

  destroy(): void {
    super.destroy()
    this._hover.abort()
    this._scene?._watching.delete(this._name)
    for (const button of this._buttons.values()) button.remove()
    if (this._hovered) cancelAnimationFrame(this._hovered)
  }
}

/** Drag what is drawn on a canvas, given itself or by selector, or what is in a `Scene`. */
export function canvasDrag<T extends object>(scene: Scene<T>, options?: SceneDragOptions<T>): CanvasDrag<T & Point>
export function canvasDrag<T extends Point>(canvas: HTMLElement | string, options: CanvasDragOptions<T>): CanvasDrag<T>
export function canvasDrag(on: unknown, options: unknown = {}): CanvasDrag<any> {
  return new CanvasDrag(on instanceof Scene ? on : find(on as HTMLElement), options as CanvasDragOptions<any>)
}

export { nextPaint } from './nano'
export { scene, Scene } from './scene'
export type { Box, Camera, SceneOptions } from './scene'
export default canvasDrag
