// Resizing from edges and corners

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext, Point } from './types'
import { runModifiers } from './types'
import { coast } from './coast'
import type { Momentum } from './coast'
import { clamp, find, inHandle, listen } from './dom'
import { Space, readPlacement, writePlacement } from './space'
import type { Placement } from './space'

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
  minWidth?: number
  minHeight?: number
  maxWidth?: number
  maxHeight?: number
  aspectRatio?: number | 'preserve'
  square?: boolean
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
  /** The cursor to give back when the pointer leaves the edge. */
  _idleCursor: string | null = null
  _hover: AbortController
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
      pointerleave: () => this._active || this._showCursor(null),
    })
  }

  _wants(e: PointerEvent): boolean {
    return !!this._findEdges(e)
  }

  _findEdges(e: PointerEvent): Edges | null {
    const { left, top, width, height } = this.getRect()
    const { handleSize = 10, edges = { top: true, right: true, bottom: true, left: true } } = this._resize
    const x = e.clientX - left
    const y = e.clientY - top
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
    const cursor = !horizontal ? 'ns' : !vertical ? 'ew' : top === left ? 'nwse' : 'nesw'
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
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._resize.rectChecker)
      this._space.capture(
        el,
        this._place,
        () => this._invalidate(),
        // Growing moves the centre by half as much.
        render
          ? null
          : () => ({
              x: this._place.x - x + (this._size.width - this._startSize.width) / 2,
              y: this._place.y - y + (this._size.height - this._startSize.height) / 2,
            }),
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
    this._size = { ...size }
    const { square, aspectRatio, modifiers, onResizeStart } = this._resize
    this._ratio = square ? 1 : aspectRatio === 'preserve' ? size.width / size.height : aspectRatio || 0

    this._laid = { x: 0, y: 0 }
    if (!render) el.style.willChange = 'width, height, transform'
    this._context = {
      element: el,
      edges: { ...this._edges },
      startPosition: { x, y },
      startSize: size,
      scale: { x: scaleX, y: scaleY },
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

  _onMove(e: InteractionEvent): void {
    if (!this._edges) return
    const { total, current, velocity } = e.pointers[0]
    const origin = this.getOrigin()
    this._pull(total, velocity, { x: current.x + origin.x, y: current.y + origin.y })
    this._resize.onResizeMove?.(this._toResizeEvent(e))
  }

  /** Resize as if the pointer had moved this far. */
  _pull(total: Point, velocity: Point, pointer: Point | null): void {
    const f = this._edges!
    const { _ratio: ratio, _startSize: start, _from: from, _place: place, _size: size } = this
    const { invert, grid, modifiers } = this._resize
    const moved = this._space.toLocal(total.x, total.y)

    let width = start.width + (f.right ? moved.x : f.left ? -moved.x : 0)
    let height = start.height + (f.bottom ? moved.y : f.top ? -moved.y : 0)
    const flips = invert === 'reposition'
    const flipX = flips && width < 0
    const flipY = flips && height < 0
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

    // The edge that is not being dragged stays where it is, whatever the limits did to the size.
    const fromRight = f.left !== flipX
    const fromBottom = f.top !== flipY
    place.x = from.x + (f.left ? start.width : 0) - (fromRight ? size.width : 0)
    place.y = from.y + (f.top ? start.height : 0) - (fromBottom ? size.height : 0)

    if (modifiers?.length) {
      const c = this._fillContext(velocity, moved, pointer)
      for (const modifier of modifiers) {
        const { x, y } = c.position
        const { width: w, height: h } = c.size!
        modifier.modify(c)
        // One that only knows sizes leaves it to us to keep the far edge in place.
        if (fromRight && c.position.x === x) c.position.x += w - c.size!.width
        if (fromBottom && c.position.y === y) c.position.y += h - c.size!.height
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
    runModifiers(modifiers, 'onEnd', c)
    if (revert) {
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
    const stop = coast(
      v,
      this._resize.momentum,
      (dt) => {
        total.x += v.x * dt
        total.y += v.y * dt
        this._pull(total, v, null)
      },
      () => this._halt!(),
    )
    if (!stop) return false
    this._halt = () => {
      stop()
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
    }
    return { ...this._size }
  }

  /** Update resize options in place. Safe mid-interaction: limits apply from the next move. */
  updateOptions(partial: Partial<ResizeOptions>): void {
    super.updateOptions({ ...partial, threshold: 0 })
    const { modifiers } = this._resize
    Object.assign(this._resize, partial)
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
