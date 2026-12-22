// Resizing from edges and corners

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext, Point } from './types'
import { runModifiers } from './types'
import { coast } from './coast'
import type { Momentum } from './coast'
import { clamp, find, inHandle, keyAction, listen, stop } from './dom'
import type { Keys } from './dom'
import { announce, clearHandleAttrs, getMessages, setHandleAttrs } from './aria'
import { Space, originOf, readPlacement, toScreen, turnOf, turned, writePlacement } from './space'
import type { Placement, Turn } from './space'

export type Edge = boolean | string | HTMLElement

export interface ResizeOptions extends PointrixOptions {
  /**
   * What can be dragged (default: all four sides). `true` means the border
   * itself. A selector or an element inside this one makes that the handle.
   */
  edges?: {
    top?: Edge
    right?: Edge
    bottom?: Edge
    left?: Edge
  }
  handleSize?: number
  /**
   * Resizing with the keyboard: arrows on a focused handle move it, and Shift
   * moves it further. Only for handles that are elements. On by default unless
   * `aria` is false. `step` is in pixels (default 10, or one `grid` cell).
   */
  keyboard?: boolean | { step?: number; largeStep?: number; keys?: Keys }
  /** Make handles that are elements focusable, and name their role (default true). */
  aria?: boolean
  minWidth?: number
  minHeight?: number
  maxWidth?: number
  maxHeight?: number
  /**
   * Width divided by height, or `'preserve'` for what it is at the start. A function can decide by
   * the event, such as only with Shift: `(e) => e.shiftKey && 'preserve'`.
   */
  aspectRatio?: number | 'preserve' | ((event: InteractionEvent) => number | 'preserve' | false | undefined)
  square?: boolean
  /**
   * Keep the pivot in place and not the opposite side, so that both sides move. The pivot is the
   * `transform-origin`, which is the centre unless it was changed. With `'across'` this goes only
   * for the direction that is not pulled: a side that keeps its ratio then grows evenly to both
   * sides, as in design tools. A function can decide by the event, such as only with Alt.
   */
  fromPivot?: boolean | 'across' | ((event: InteractionEvent) => boolean | 'across')
  invert?: 'none' | 'negate' | 'reposition'
  grid?: { width: number; height: number }
  modifiers?: Modifier[]
  cursorChecker?: (edge: string | null) => string
  onResizeStart?: (event: ResizeEvent) => void
  onResizeMove?: (event: ResizeEvent) => void
  onResizeEnd?: (event: ResizeEvent) => void
  /** Keep growing or shrinking after a quick release. The same options as for dragging. */
  momentum?: boolean | Momentum
  /** The size came to rest: right after onResizeEnd, or once momentum finishes. */
  onResizeSettle?: (size: { width: number; height: number }) => void
  /** Show the size yourself. The element is then not touched, and this runs for every change. */
  render?: (rect: { x: number; y: number; width: number; height: number }, element: HTMLElement) => void
}

export interface ResizeEvent extends InteractionEvent {
  width: number
  height: number
  deltaWidth: number
  deltaHeight: number
  edges: {
    top: boolean
    right: boolean
    bottom: boolean
    left: boolean
  }
  /** Pulled past the opposite side, with `invert: 'reposition'`. */
  flipped: { x: boolean; y: boolean }
}

interface Edges {
  top: boolean
  right: boolean
  bottom: boolean
  left: boolean
}

interface Size {
  width: number
  height: number
}

export class Resizable extends Pointrix {
  _resize: ResizeOptions
  _place: Placement = { x: 0, y: 0, rest: '' }
  _from: Point = { x: 0, y: 0 }
  /** Not a number until something needs it, as nothing has been measured yet. */
  _size: Size = { width: NaN, height: NaN }
  _startSize: Size = { width: 0, height: 0 }
  /** Where the layout put the element at the start. */
  _laid: Point = { x: 0, y: 0 }
  _startStyle = { width: '', height: '', transform: '' }
  _space = new Space()
  _edges: Edges | null = null
  _ratio = 0
  _flipped = { x: false, y: false }
  /** The cursor to give back when the pointer leaves the edge. */
  _idleCursor: string | null = null
  _hover: AbortController
  _keys: AbortController
  _handles: HTMLElement[] = []
  /** The handle that a key moves. */
  _held: Edges | null = null
  _turn: Turn | null = null
  /** Where the pivot is, as shares of the size, and whether it is what stays. */
  _pivot: Point = { x: 0.5, y: 0.5 }
  _pivots: boolean | 'across' = false
  /** From the element's own pixels to the screen, while the pointer is over it. */
  _aim: DOMMatrix | undefined
  /** Ends momentum. */
  _halt: (() => void) | undefined
  _context = {} as ModifierContext
  _resizeEvent = {} as ResizeEvent

  constructor(element: HTMLElement, options: ResizeOptions = {}) {
    // Edges leave no room for a click, so there is no movement threshold.
    super(element, { ...options, threshold: 0 })
    this._resize = { ...options }
    this.priority = 10
    this._maxPointers = 1
    this._hover = listen(element, {
      // Pressed buttons mean a drag or a selection is running, and measuring would cost a layout.
      pointermove: (e) => e.buttons || this._showCursor(this._enabled ? this._findEdges(e) : null),
      pointerleave: () => {
        this._aim = undefined
        if (!this._active) this._showCursor(null)
      },
    })
    this._keys = listen(element, { keydown: (e) => this._keyDown(e) })
    this._describe()
  }

  _describe(): void {
    for (const el of this._handles) clearHandleAttrs(el)
    this._handles = []
    const { aria, keyboard, edges } = this._resize
    if (aria === false || keyboard === false) return
    const found = new Set<HTMLElement>()
    for (const edge of Object.values(edges ?? {})) {
      if (typeof edge === 'string') for (const el of this._element.querySelectorAll<HTMLElement>(edge)) found.add(el)
      else if (typeof edge === 'object') found.add(edge)
    }
    this._handles = [...found]
    for (const el of found) setHandleAttrs(el, this._element)
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._resize.aria !== false, edges = {}, grid } = this._resize
    const step = keyboard && keyAction(e, keyboard)
    if (!Array.isArray(step) || this._active) return
    const on = (edge: Edge | undefined) => !!edge && edge !== true && inHandle(e.target as Element, this._element, edge)
    const held = { top: on(edges.top), right: on(edges.right), bottom: on(edges.bottom), left: on(edges.left) }
    const [x, y] = step
    // An arrow that this handle cannot follow is left to the page.
    if (!(x && (held.left || held.right)) && !(y && (held.top || held.bottom))) return
    stop(e)
    const { step: small = 10, largeStep = small * 5 } = keyboard === true ? {} : keyboard || {}
    const by = e.shiftKey ? largeStep : small
    this._held = held
    if (this.grab()) {
      // Along the element's own sides, whichever way they point on screen.
      const at = turned(
        this._matrix() ?? new DOMMatrix(),
        x * Math.max(by, grid?.width ?? 0),
        y * Math.max(by, grid?.height ?? 0),
      )
      this.moveBy(at.x, at.y)
      this.release()
      const { width, height } = this.getSize()
      announce(getMessages().resized(Math.round(width), Math.round(height)), this._element)
    }
    this._held = null
  }

  /** From the element's own pixels to the screen, rotations of its own included. */
  _matrix(): DOMMatrix | undefined {
    const el = this._element
    if (!globalThis.DOMMatrix || this._resize.rectChecker || !el.offsetWidth) return
    return toScreen(el).multiply(new DOMMatrix(readPlacement(el, { x: 0, y: 0, rest: '' }).rest))
  }

  _wants(e: PointerEvent): boolean {
    this._aim = undefined
    return !!this._findEdges(e)
  }

  _findEdges(e: PointerEvent): Edges | null {
    if (this._held) return this._held
    const { left, top, width: w, height: h } = this.getRect()
    const { handleSize = 10, edges = { top: true, right: true, bottom: true, left: true } } = this._resize
    let [x, y, width, height] = [e.clientX - left, e.clientY - top, w, h]
    const m = (this._aim ??= this._matrix())
    if (m && (m.b || m.c || m.a < 0 || m.d < 0)) {
      // Turned or mirrored: measure along its own sides, from the centre, which stays the centre.
      const p = turned(m.inverse(), x - w / 2, y - h / 2)
      const across = Math.hypot(m.a, m.b)
      const along = Math.hypot(m.c, m.d)
      width = this._element.offsetWidth * across
      height = this._element.offsetHeight * along
      x = p.x * across + width / 2
      y = p.y * along + height / 2
    }
    // Without a pointer it grows from its bottom right corner.
    const keys = this._virtual
    const on = (edge: Edge | undefined, near: boolean) =>
      edge === true ? near : !!edge && (keys ? near : inHandle(e.target as Element, this._element, edge))
    const found: Edges = { top: on(edges.top, !keys && y < handleSize), right: false, bottom: false, left: false }
    found.bottom = !found.top && on(edges.bottom, keys || y > height - handleSize)
    found.left = on(edges.left, !keys && x < handleSize)
    found.right = !found.left && on(edges.right, keys || x > width - handleSize)
    return found.top || found.bottom || found.left || found.right ? found : null
  }

  _showCursor(edges: Edges | null): void {
    const { style } = this._element
    if (!edges) {
      // Such as the one a Draggable on the same element set.
      if (this._idleCursor !== null) style.cursor = this._idleCursor
      this._idleCursor = null
      return
    }
    this._idleCursor ??= style.cursor
    const { top, bottom, left, right } = edges
    const vertical = top ? 'top' : bottom ? 'bottom' : ''
    const horizontal = left ? 'left' : right ? 'right' : ''
    const name = vertical && horizontal ? `${vertical}-${horizontal}` : vertical || horizontal
    const way = turned(this._aim ?? ({ a: 1, b: 0, c: 0, d: 1 } as DOMMatrix), +right - +left, +bottom - +top)
    const eighth = Math.round((Math.atan2(way.y, way.x) / Math.PI) * 4 + 8) % 4
    const cursor = ['ew', 'nwse', 'ns', 'nesw'][eighth]
    style.cursor = this._resize.cursorChecker?.(name) ?? `${cursor}-resize`
  }

  _onPointer(): void {
    this._halt?.()
  }

  _onStart(e: InteractionEvent): void {
    const el = this._element
    this._halt?.()
    const { render } = this._resize
    this._edges = this._findEdges(e.originalEvent)
    if (!this._edges) return
    const { width, height, transform } = el.style
    this._startStyle = { width, height, transform }
    const { x, y } = render ? this._place : readPlacement(el, this._place)
    this._from = { x, y }
    this._turn = render || this._resize.rectChecker ? null : turnOf(el, this._place.rest)
    this._pivot = originOf(el)
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._resize.rectChecker)
      this._space.capture(
        el,
        this._place,
        () => this._invalidate(),
        // Growing moves the centre by half as much.
        render
          ? null
          : () => {
              const half = this._reach(this._size, 0.5, 0.5)
              const was = this._reach(this._startSize, 0.5, 0.5)
              return { x: this._place.x - x + half.x - was.x, y: this._place.y - y + half.y - was.y }
            },
      )

    const rect = this.getRect()
    const style = getComputedStyle(el)
    const { scaleX, scaleY } = this._space
    const size =
      render && !Number.isNaN(this._size.width)
        ? { ...this._size }
        : {
            width: parseFloat(style.width) || rect.width / scaleX,
            height: parseFloat(style.height) || rect.height / scaleY,
          }
    this._startSize = size
    this._flipped = { x: false, y: false }
    this._size = { ...size }
    const { modifiers, onResizeStart } = this._resize
    this._decide(e)

    this._laid = { x: 0, y: 0 }
    if (!render) el.style.willChange = 'width, height, transform'
    this._context = {
      element: el,
      edges: { ...this._edges },
      startPosition: { x, y },
      startSize: size,
      scale: { x: scaleX, y: scaleY },
      event: e,
      turn: this._turn?.rest,
      onScroll: () => {
        this._space.follow()
        this._flush()
      },
    } as ModifierContext
    runModifiers(modifiers, 'onStart', this._fillContext({ x: 0, y: 0 }, { x: 0, y: 0 }, null))
    onResizeStart?.(this._toResizeEvent(e))
  }

  _fillContext(velocity: Point, delta: Point, pointer: Point | null): ModifierContext {
    const { x, y } = this._place
    return Object.assign(this._context, {
      position: { x, y },
      size: { ...this._size },
      velocity: { ...velocity },
      delta,
      pointer,
    })
  }

  /** Ask the options that can depend on the event. */
  _decide(e: InteractionEvent): void {
    const { square, aspectRatio, fromPivot = false } = this._resize
    const { width, height } = this._startSize
    const ratio = square ? 1 : typeof aspectRatio === 'function' ? aspectRatio(e) : aspectRatio
    this._ratio = ratio === 'preserve' ? width / height : ratio || 0
    this._pivots = typeof fromPivot === 'function' ? fromPivot(e) : fromPivot
  }

  _onMove(e: InteractionEvent): void {
    if (!this._edges) return
    const { total, current, velocity } = e.pointers[0]
    const origin = this.getOrigin()
    this._decide(e)
    this._context.event = e
    this._pull(total, velocity, { x: current.x + origin.x, y: current.y + origin.y })
    this._resize.onResizeMove?.(this._toResizeEvent(e))
  }

  /** Where a point of the box is, given as shares of its size, when the box is at position 0. */
  _reach({ width, height }: Size, x: number, y: number): Point {
    const t = this._turn
    if (!t) return { x: width * x, y: height * y }
    const { origin: o, undo, rest } = t
    const p = turned(undo, o.x * width, o.y * height)
    const q = turned(rest, (x - o.x) * width, (y - o.y) * height)
    return { x: p.x + q.x, y: p.y + q.y }
  }

  /** Resize as if the pointer had moved this far. */
  _pull(total: Point, velocity: Point, pointer: Point | null): void {
    const f = this._edges!
    const { _ratio: ratio, _startSize: start, _from: from, _place: place, _size: size } = this
    const { invert, grid, modifiers } = this._resize
    let moved = this._space.toLocal(total.x, total.y)
    if (this._turn) moved = turned(this._turn.rest.inverse(), moved.x, moved.y)

    const by = this._pivots
    const anchor = {
      x: by === true || (by && !f.left && !f.right) ? this._pivot.x : +f.left,
      y: by === true || (by && !f.top && !f.bottom) ? this._pivot.y : +f.top,
    }
    // How much longer it gets when the edge at a share moves this far. Not at all from the edge itself.
    const longer = (by: number, edge: number, still: number) =>
      Math.abs(edge - still) < 0.01 ? 0 : by / (edge - still)
    let width = start.width + (f.right || f.left ? longer(moved.x, +f.right, anchor.x) : 0)
    let height = start.height + (f.bottom || f.top ? longer(moved.y, +f.bottom, anchor.y) : 0)
    const flips = invert === 'reposition'
    const flipX = flips && width < 0
    const flipY = flips && height < 0
    this._flipped = { x: flipX, y: flipY }
    if (flipX) width = -width
    if (flipY) height = -height

    if (ratio) {
      const sideways = f.left || f.right
      // A corner follows the direction that moved most.
      const byWidth =
        sideways && (f.top || f.bottom) ? Math.abs(width - start.width) > Math.abs(height - start.height) : sideways
      if (byWidth) height = width / ratio
      else width = height * ratio
    }
    if (grid) {
      width = Math.round(width / grid.width) * grid.width
      height = Math.round(height / grid.height) * grid.height
    }

    const { minWidth = 50, minHeight = 50, maxWidth = Infinity, maxHeight = Infinity } = this._resize
    // One pixel, not the usual minimum, or the element would stick before it flips.
    let minW = invert === 'negate' ? -Infinity : flips ? 1 : minWidth
    let minH = invert === 'negate' ? -Infinity : flips ? 1 : minHeight
    let maxW = maxWidth
    let maxH = maxHeight
    if (ratio) {
      minW = Math.max(minW, minH * ratio)
      maxW = Math.min(maxW, maxH * ratio)
      minH = minW / ratio
      maxH = maxW / ratio
    }
    size.width = clamp(width, minW, maxW)
    size.height = clamp(height, minH, maxH)

    // The anchor stays where it is, whatever the limits did to the size.
    const was = this._reach(start, anchor.x, anchor.y)
    if (flipX) anchor.x = 1 - anchor.x
    if (flipY) anchor.y = 1 - anchor.y
    const still = (s: Size) => this._reach(s, anchor.x, anchor.y)
    const now = still(size)
    place.x = from.x + was.x - now.x
    place.y = from.y + was.y - now.y

    if (modifiers?.length) {
      const c = this._fillContext(velocity, moved, pointer)
      c.anchor = anchor
      c.ratio = ratio
      for (const modifier of modifiers) {
        const { x, y } = c.position
        const before = still(c.size!)
        modifier.modify(c)
        // One that only knows sizes leaves it to us to keep the far edge in place.
        const after = still(c.size!)
        if (c.position.x === x) c.position.x += before.x - after.x
        if (c.position.y === y) c.position.y += before.y - after.y
      }
      const { width: w, height: h } = c.size!
      if (ratio && Math.abs(w - h * ratio) > 0.01) {
        // One of them changed a side, and the other side goes along.
        if (w === size.width) c.size!.width = h * ratio
        else c.size!.height = w / ratio
        const now = still(c.size!)
        c.position.x = from.x + was.x - now.x
        c.position.y = from.y + was.y - now.y
      }
      Object.assign(place, c.position)
      Object.assign(size, c.size)
    }
    this._write()
  }

  _write(): void {
    const { _place: place, _size: size, _element: el } = this
    const { render } = this._resize
    if (render) {
      render({ x: place.x, y: place.y, ...size }, el)
      return
    }
    const laid = this._laid
    laid.x -= el.offsetLeft || 0
    laid.y -= el.offsetTop || 0
    el.style.width = `${size.width}px`
    el.style.height = `${size.height}px`
    // Right-to-left, centred or right-aligned boxes do not grow to the right alone.
    const { x, y } = place
    place.x -= laid.x += el.offsetLeft || 0
    place.y -= laid.y += el.offsetTop || 0
    writePlacement(el, place)
    place.x = x
    place.y = y
  }

  _onEnd(e: InteractionEvent, revert: boolean): void {
    if (!this._edges) return
    const el = this._element
    const { modifiers, onResizeEnd, render } = this._resize
    const { _place: place, _size: size } = this
    const c = this._fillContext({ x: 0, y: 0 }, { x: 0, y: 0 }, null)
    c.reverted = revert
    c.event = e
    runModifiers(modifiers, 'onEnd', c)
    if (revert) {
      this._flipped = { x: false, y: false }
      Object.assign(size, this._startSize)
      Object.assign(place, this._from)
      if (render) this._write()
      else Object.assign(el.style, this._startStyle)
    } else if (
      !e.cancelled &&
      (c.position.x !== place.x ||
        c.position.y !== place.y ||
        c.size!.width !== size.width ||
        c.size!.height !== size.height)
    ) {
      Object.assign(place, c.position)
      Object.assign(size, c.size)
      this._write()
    }
    this._space.release()
    el.style.willChange = ''
    onResizeEnd?.(this._toResizeEvent(e))
    if (this._destroyed) return
    const { total, velocity } = e.pointers[0]
    if (!e.cancelled && e.input === 'pointer' && this._throw({ ...total }, { ...velocity })) return
    this._rest()
  }

  _rest(): void {
    this._edges = null
    if (!this._destroyed) this._resize.onResizeSettle?.(this.getSize())
  }

  /** Go on with the speed of the release. Returns false if it was too slow for that. */
  _throw(total: Point, v: Point): boolean {
    const end = coast(
      v,
      this._resize.momentum,
      (dt) => {
        total.x += v.x * dt
        total.y += v.y * dt
        this._pull(total, v, null)
      },
      () => this._halt!(),
    )
    if (!end) return false
    this._halt = () => {
      end()
      this._halt = undefined
      this._rest()
    }
    return true
  }

  _toResizeEvent(e: InteractionEvent): ResizeEvent {
    const event = Object.assign(this._resizeEvent, e, this._size)
    event.deltaWidth = this._size.width - this._startSize.width
    event.deltaHeight = this._size.height - this._startSize.height
    event.edges = { ...this._edges! }
    event.flipped = this._flipped
    return event
  }

  setSize(width: number, height: number): void {
    this._halt?.()
    this._size = { width, height }
    if (this._resize.render) {
      this._write()
      return
    }
    this._element.style.width = `${width}px`
    this._element.style.height = `${height}px`
  }

  getSize(): Size {
    if (Number.isNaN(this._size.width)) {
      const { width, height } = getComputedStyle(this._element)
      this._size = { width: parseFloat(width) || 0, height: parseFloat(height) || 0 }
    } else if (!this._edges && !this._resize.render) {
      // Someone else may have resized it since.
      const { width, height } = this._element.style
      if (width.endsWith('px')) this._size.width = parseFloat(width)
      if (height.endsWith('px')) this._size.height = parseFloat(height)
    }
    return { ...this._size }
  }

  /** Update resize options in place. Safe mid-interaction: limits apply from the next move. */
  updateOptions(partial: Partial<ResizeOptions>): void {
    super.updateOptions({ ...partial, threshold: 0 })
    const { modifiers } = this._resize
    Object.assign(this._resize, partial)
    if (['edges', 'aria', 'keyboard'].some((k) => k in partial)) this._describe()
    if (this._active && this._edges && this._resize.modifiers !== modifiers) {
      runModifiers(modifiers, 'onEnd', this._context)
      runModifiers(this._resize.modifiers, 'onStart', this._context)
    }
  }

  destroy(): void {
    if (this._active) runModifiers(this._resize.modifiers, 'onEnd', this._context)
    super.destroy()
    this._halt?.()
    this._hover.abort()
    this._keys.abort()
    for (const el of this._handles) clearHandleAttrs(el)
    this._space.release()
    this._showCursor(null)
    this._element.style.willChange = ''
  }
}

/** Make an element resizable, given itself or by selector. */
export function resizable(element: HTMLElement | string, options?: ResizeOptions): Resizable {
  return new Resizable(find(element), options)
}

export default resizable
