// Things that are drawn and not elements: what is at a point, where a thing is, and how to put it elsewhere.
// Everything that works with elements asks a scene instead when it is given one.

import { nextPaint } from './nano'
import { find } from './dom'
import { toScreen, turned } from './space'
import type { Point } from './types'

/** The numbers of a `DOMMatrix`, which can be passed as it is. */
export interface Camera {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

/** A box in the coordinates of the drawing, before it is turned around its centre by `angle` degrees. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
  angle?: number
}

export interface SceneOptions<T> {
  /** Everything that can be touched, in drawing order, so the last is on top. */
  objects: () => Iterable<T>
  /** Where one is. Default: its own `x`, `y`, `width`, `height` and `angle`. */
  box?: (object: T) => Box
  /** Whether a point is on it. Default: inside its box, turned as that is. */
  hit?: (object: T, point: Point) => boolean
  /** Take over a new place. Default: written into the object, as far as it has these. */
  place?: (object: T, box: Box) => void
  /** From your coordinates to pixels of the canvas, such as `view.matrix`. Default: they are the same. */
  camera?: () => Camera
  /** Draw all of it. Called at most once a frame, in the same frame as what changed. */
  draw?: () => void
  /**
   * What an object is called. Each then has a button inside the canvas, which does not show but takes the focus.
   * So it can be chosen and moved with the keyboard, and screen readers find it.
   */
  label?: (object: T) => string
  /** An object got the focus, or null when that has left. Draw something around it. */
  onFocus?: (object: T | null) => void
}

export const PLAIN: Camera = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }

/** Which point of a drawing is at a point of the window. */
export function toDrawing(el: HTMLElement, camera: Camera, x: number, y: number): Point {
  const r = el.getBoundingClientRect()
  const px = ((x - r.left) * (el.offsetWidth || r.width)) / (r.width || 1) - el.clientLeft - camera.e
  const py = ((y - r.top) * (el.offsetHeight || r.height)) / (r.height || 1) - el.clientTop - camera.f
  const det = camera.a * camera.d - camera.b * camera.c
  return { x: (camera.d * px - camera.c * py) / det, y: (camera.a * py - camera.b * px) / det }
}

export class Scene<T extends object = object> {
  readonly element: HTMLElement
  _scene: SceneOptions<T>
  _buttons = new Map<T, HTMLButtonElement>()
  _draw = () => {
    this._name()
    this._scene.draw?.()
  }

  constructor(element: HTMLElement, options: SceneOptions<T>) {
    this.element = element
    this._scene = options
    this._name()
  }

  /** Keep a button for every object, in drawing order. */
  _name(): void {
    const { label, onFocus } = this._scene
    if (!label) return
    const objects = this.objects
    for (const [object, button] of this._buttons) {
      if (objects.includes(object)) continue
      button.remove()
      this._buttons.delete(object)
    }
    let last: Element | null = null
    for (const object of objects) {
      let button = this._buttons.get(object)
      if (!button) {
        button = this.element.ownerDocument.createElement('button')
        button.type = 'button'
        button.addEventListener('focus', () => onFocus?.(object))
        button.addEventListener('blur', () => onFocus?.(null))
        this._buttons.set(object, button)
      }
      const name = label(object)
      if (button.textContent !== name) button.textContent = name
      // Only what is out of place is moved, as that takes the focus away.
      const next: Element | null = last ? last.nextElementSibling : this.element.firstElementChild
      if (next !== button) this.element.insertBefore(button, next)
      last = button
    }
  }

  /** The object whose button this is. */
  _of(target: EventTarget | null): T | null {
    for (const [object, button] of this._buttons) if (button === target) return object
    return null
  }

  get camera(): Camera {
    return this._scene.camera?.() ?? PLAIN
  }

  /** In drawing order. */
  get objects(): T[] {
    return [...this._scene.objects()]
  }

  box(object: T): Box {
    return this._scene.box?.(object) ?? (object as unknown as Box)
  }

  /** What is at a point of the window. */
  at(x: number, y: number): T | null {
    const point = toDrawing(this.element, this.camera, x, y)
    const { hit = (o: T, p: Point) => this._holds(o, p) } = this._scene
    return this.objects.reverse().find((o) => hit(o, point)) ?? null
  }

  _holds(object: T, { x, y }: Point): boolean {
    const b = this.box(object)
    const a = ((b.angle ?? 0) * Math.PI) / -180
    const [dx, dy] = [x - b.x - b.width / 2, y - b.y - b.height / 2]
    return (
      Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.width / 2 &&
      Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.height / 2
    )
  }

  /** Which point of the drawing is at a point of the window. */
  toScene(x: number, y: number): Point {
    return toDrawing(this.element, this.camera, x, y)
  }

  /** The box around an object on the screen, for `guides`, `solid`, or an element that should be over it. */
  rect(object: T): DOMRect {
    const el = this.element
    const outer = el.getBoundingClientRect()
    const { a, b, c, d, e, f } = this.camera
    const { x, y, width, height, angle = 0 } = this.box(object)
    const turn = (angle * Math.PI) / 180
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const page = globalThis.DOMMatrix ? toScreen(el).multiply(new DOMMatrix(getComputedStyle(el).transform)) : PLAIN
    // Everything goes by the middle of the canvas, which stays the middle however the page turns it.
    const [mx, my] = [(el.offsetWidth || outer.width) / 2, (el.offsetHeight || outer.height) / 2]
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [sx, sy] of [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ]) {
      const px = x + width / 2 + sx * width * cos - sy * height * sin
      const py = y + height / 2 + sx * width * sin + sy * height * cos
      const p = turned(
        page as DOMMatrix,
        a * px + c * py + e + el.clientLeft - mx,
        b * px + d * py + f + el.clientTop - my,
      )
      left = Math.min(left, p.x)
      right = Math.max(right, p.x)
      top = Math.min(top, p.y)
      bottom = Math.max(bottom, p.y)
    }
    return new DOMRect(outer.x + outer.width / 2 + left, outer.y + outer.height / 2 + top, right - left, bottom - top)
  }

  /** Put an object somewhere, and draw. What is left out stays as it is. */
  place(object: T, to: Partial<Box>): void {
    const { x, y, width, height, angle } = { ...this.box(object), ...to }
    const box: Box = { x, y, width, height, angle }
    if (this._scene.place) this._scene.place(object, box)
    else
      for (const k of ['x', 'y', 'width', 'height', 'angle'] as const)
        if (k in object) Object.assign(object, { [k]: box[k] })
    this.redraw()
  }

  /** Something changed. It is drawn once, at the end of this frame. */
  redraw(): void {
    nextPaint(this._draw)
  }

  /** Take the buttons away. */
  destroy(): void {
    for (const button of this._buttons.values()) button.remove()
    this._buttons.clear()
    this._scene = { ...this._scene, label: undefined }
  }

  /** An object as `together` and others want it, which move things by their position. */
  mover(object: T): { getPosition(): Point; setPosition(x: number, y: number): void } {
    return {
      getPosition: () => {
        const { x, y } = this.box(object)
        return { x, y }
      },
      setPosition: (x, y) => this.place(object, { x, y }),
    }
  }
}

/** Tell the library about things that are drawn, on a canvas, with WebGL or in any other way. */
export function scene<T extends object>(element: HTMLElement | string, options: SceneOptions<T>): Scene<T> {
  return new Scene(find(element), options)
}

export default scene
