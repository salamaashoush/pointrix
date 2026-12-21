// Resizing from edges and corners

import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Modifier, ModifierContext } from './types'
import { applyModifiers } from './types'
import { Space, readPlacement, writePlacement } from './space'
import type { Placement } from './space'

export interface ResizeOptions extends PointrixOptions {
  edges?: {
    top?: boolean
    right?: boolean
    bottom?: boolean
    left?: boolean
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

type Edge = 'top' | 'right' | 'bottom' | 'left' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | null

const ALL_EDGES = { top: true, right: true, bottom: true, left: true }

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

export class Resizable extends Pointrix {
  private resizeOptions: ResizeOptions
  private startSize = { width: 0, height: 0 }
  private currentSize = { width: 0, height: 0 }
  private place: Placement = { x: 0, y: 0, rest: '' }
  private startPos = { x: 0, y: 0 }
  private startStyle = { width: '', height: '', transform: '' }
  private space = new Space()
  private travelled = { x: 0, y: 0 }
  private activeEdge: Edge = null
  private edgeFlags = { top: false, right: false, bottom: false, left: false }
  private aspectRatio: number | null = null
  private hovering = false
  private idleCursor = ''
  private bound = new AbortController()
  private dragBinding: AbortController | null = null
  private modifierContext: ModifierContext = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    element: null as unknown as HTMLElement,
    startPosition: { x: 0, y: 0 },
    delta: { x: 0, y: 0 },
    edges: { top: false, right: false, bottom: false, left: false },
    size: { width: 0, height: 0 },
    startSize: { width: 0, height: 0 },
    pointer: null,
    scale: { x: 1, y: 1 },
  }
  private cachedResizeEvent: ResizeEvent = {
    target: null as unknown as HTMLElement,
    originalEvent: null as unknown as PointerEvent,
    pointers: [],
    isPrimary: true,
    cancelled: false,
    input: 'pointer',
    width: 0,
    height: 0,
    deltaWidth: 0,
    deltaHeight: 0,
    edges: { top: false, right: false, bottom: false, left: false },
  }

  constructor(element: HTMLElement, options: ResizeOptions = {}) {
    // Edges leave no room for a click, so there is no movement threshold.
    super(element, { ...options, threshold: 0 })
    this.resizeOptions = { ...options }
    if (this.resizeOptions.square) this.resizeOptions.aspectRatio = 1
    this.priority = 10
    this.maxPointers = 1

    const { signal } = this.bound
    element.addEventListener('pointermove', this.updateCursor, { signal })
    element.addEventListener('pointerleave', () => !this.activeEdge && this.restoreCursor(), { signal })
  }

  protected shouldHandleEvent(e: PointerEvent): boolean {
    return this.detectEdge(e) !== null
  }

  private updateCursor = (e: PointerEvent): void => {
    // Pressed buttons mean a drag or a selection is running, and measuring would cost a layout.
    if (this.activeEdge || e.buttons !== 0) return
    const edge = this.enabled ? this.detectEdge(e) : null
    if (!edge) {
      this.restoreCursor()
      return
    }
    if (!this.hovering) {
      this.hovering = true
      this.idleCursor = this.element.style.cursor
    }
    const { cursorChecker } = this.resizeOptions
    this.element.style.cursor = cursorChecker ? cursorChecker(edge) : this.getCursor(edge)
  }

  /** Give back the cursor that was there, such as the one a Draggable on the same element set. */
  private restoreCursor(): void {
    if (!this.hovering) return
    this.hovering = false
    this.element.style.cursor = this.idleCursor
  }

  private detectEdge(e: PointerEvent): Edge {
    const rect = this.getRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const handleSize = this.resizeOptions.handleSize ?? 10
    const edges = this.resizeOptions.edges ?? ALL_EDGES

    const vertical = edges.top && y < handleSize ? 'top' : edges.bottom && y > rect.height - handleSize ? 'bottom' : ''
    const horizontal = edges.left && x < handleSize ? 'left' : edges.right && x > rect.width - handleSize ? 'right' : ''
    if (vertical && horizontal) return `${vertical}-${horizontal}`
    return vertical || horizontal || null
  }

  private getCursor(edge: Edge): string {
    switch (edge) {
      case 'top':
      case 'bottom':
        return 'ns-resize'
      case 'left':
      case 'right':
        return 'ew-resize'
      case 'top-left':
      case 'bottom-right':
        return 'nwse-resize'
      case 'top-right':
      case 'bottom-left':
        return 'nesw-resize'
      default:
        return ''
    }
  }

  protected handleStart(e: InteractionEvent): void {
    const element = this.element
    this.activeEdge = this.detectEdge(e.originalEvent)
    if (!this.activeEdge) return

    this.edgeFlags.top = this.activeEdge.includes('top')
    this.edgeFlags.right = this.activeEdge.includes('right')
    this.edgeFlags.bottom = this.activeEdge.includes('bottom')
    this.edgeFlags.left = this.activeEdge.includes('left')

    this.startStyle.width = element.style.width
    this.startStyle.height = element.style.height
    this.startStyle.transform = element.style.transform
    readPlacement(element, this.place)
    this.startPos.x = this.place.x
    this.startPos.y = this.place.y
    this.space.capture(element)

    const rect = this.getRect()
    const style = getComputedStyle(element)
    this.startSize.width = this.currentSize.width = parseFloat(style.width) || rect.width / this.space.scaleX
    this.startSize.height = this.currentSize.height = parseFloat(style.height) || rect.height / this.space.scaleY

    const { aspectRatio } = this.resizeOptions
    this.aspectRatio = aspectRatio === 'preserve' ? this.startSize.width / this.startSize.height : (aspectRatio ?? null)

    element.style.willChange = 'width, height, transform'
    this.dragBinding = new AbortController()
    element.ownerDocument.addEventListener(
      'scroll',
      () => {
        if (this.space.readScroll()) this.invalidate()
      },
      { capture: true, passive: true, signal: this.dragBinding.signal },
    )

    if (this.resizeOptions.modifiers?.length) {
      const ctx = this.fillContext(0, 0, 0, 0)
      for (const mod of this.resizeOptions.modifiers) mod.onStart?.(ctx)
    }
    this.resizeOptions.onResizeStart?.(this.createResizeEvent(e))
  }

  private fillContext(vx: number, vy: number, dx: number, dy: number): ModifierContext {
    const ctx = this.modifierContext
    ctx.position.x = this.place.x
    ctx.position.y = this.place.y
    ctx.velocity.x = vx
    ctx.velocity.y = vy
    ctx.element = this.element
    ctx.startPosition.x = this.startPos.x
    ctx.startPosition.y = this.startPos.y
    ctx.delta.x = dx
    ctx.delta.y = dy
    Object.assign(ctx.edges!, this.edgeFlags)
    ctx.size!.width = this.currentSize.width
    ctx.size!.height = this.currentSize.height
    ctx.startSize!.width = this.startSize.width
    ctx.startSize!.height = this.startSize.height
    ctx.scale!.x = this.space.scaleX
    ctx.scale!.y = this.space.scaleY
    return ctx
  }

  /** Keep the ratio, following the edge being dragged, or the direction that moved most. */
  private applyRatio(width: number, height: number): [number, number] {
    const ratio = this.aspectRatio
    if (!ratio) return [width, height]
    const f = this.edgeFlags
    const sideways = f.left || f.right
    const upright = f.top || f.bottom
    const byWidth =
      sideways && upright ? Math.abs(width - this.startSize.width) > Math.abs(height - this.startSize.height) : sideways
    return byWidth ? [width, width / ratio] : [height * ratio, height]
  }

  protected handleMove(e: InteractionEvent): void {
    if (!this.activeEdge) return
    const options = this.resizeOptions
    const pointer = e.pointers[0]
    const f = this.edgeFlags
    const invert = options.invert ?? 'none'

    this.space.toLocal(pointer.total.x, pointer.total.y, true, this.travelled)
    const { x: dx, y: dy } = this.travelled
    let width = this.startSize.width + (f.right ? dx : f.left ? -dx : 0)
    let height = this.startSize.height + (f.bottom ? dy : f.top ? -dy : 0)

    const flipX = invert === 'reposition' && width < 0
    const flipY = invert === 'reposition' && height < 0
    if (flipX) width = -width
    if (flipY) height = -height
    ;[width, height] = this.applyRatio(width, height)

    if (options.grid) {
      width = Math.round(width / options.grid.width) * options.grid.width
      height = Math.round(height / options.grid.height) * options.grid.height
    }

    if (invert !== 'negate') {
      // One pixel, not the usual minimum, or the element would stick before it flips.
      let minW = invert === 'reposition' ? 1 : (options.minWidth ?? 50)
      let minH = invert === 'reposition' ? 1 : (options.minHeight ?? 50)
      let maxW = options.maxWidth ?? Infinity
      let maxH = options.maxHeight ?? Infinity
      const ratio = this.aspectRatio
      if (ratio) {
        minW = Math.max(minW, minH * ratio)
        maxW = Math.min(maxW, maxH * ratio)
        minH = minW / ratio
        maxH = maxW / ratio
      }
      width = clamp(width, minW, maxW)
      height = clamp(height, minH, maxH)
    } else {
      width = Math.min(width, options.maxWidth ?? Infinity)
      height = Math.min(height, options.maxHeight ?? Infinity)
    }

    // The edge that is not being dragged stays where it is, whatever the limits did to the size.
    this.place.x = this.startPos.x
    this.place.y = this.startPos.y
    if (f.left) this.place.x += this.startSize.width - (flipX ? 0 : width)
    else if (flipX) this.place.x -= width
    if (f.top) this.place.y += this.startSize.height - (flipY ? 0 : height)
    else if (flipY) this.place.y -= height
    this.currentSize.width = width
    this.currentSize.height = height

    if (options.modifiers?.length) {
      const ctx = this.fillContext(pointer.velocity.x, pointer.velocity.y, dx, dy)
      const origin = options.origin ? this.getOrigin() : { x: 0, y: 0 }
      ctx.pointer = { x: pointer.current.x + origin.x, y: pointer.current.y + origin.y }
      applyModifiers(options.modifiers, ctx)
      this.place.x = ctx.position.x
      this.place.y = ctx.position.y
      this.currentSize.width = ctx.size!.width
      this.currentSize.height = ctx.size!.height
    }

    this.element.style.width = `${this.currentSize.width}px`
    this.element.style.height = `${this.currentSize.height}px`
    if (f.left || f.top || flipX || flipY || this.place.x !== this.startPos.x || this.place.y !== this.startPos.y) {
      writePlacement(this.element, this.place)
    }

    options.onResizeMove?.(this.createResizeEvent(e))
  }

  protected handleEnd(e: InteractionEvent, revert: boolean): void {
    this.dragBinding?.abort()
    this.dragBinding = null
    this.element.style.willChange = ''
    if (!this.activeEdge) return
    this.activeEdge = null
    if (this.resizeOptions.modifiers?.length) {
      const ctx = this.fillContext(0, 0, 0, 0)
      ctx.pointer = null
      for (const mod of this.resizeOptions.modifiers) mod.onEnd?.(ctx)
    }
    if (revert) {
      Object.assign(this.element.style, this.startStyle)
      Object.assign(this.currentSize, this.startSize)
    }
    this.resizeOptions.onResizeEnd?.(this.createResizeEvent(e))
  }

  private createResizeEvent(e: InteractionEvent): ResizeEvent {
    const evt = this.cachedResizeEvent
    evt.target = e.target
    evt.originalEvent = e.originalEvent
    evt.pointers = e.pointers
    evt.isPrimary = e.isPrimary
    evt.cancelled = e.cancelled
    evt.input = e.input
    evt.width = this.currentSize.width
    evt.height = this.currentSize.height
    evt.deltaWidth = this.currentSize.width - this.startSize.width
    evt.deltaHeight = this.currentSize.height - this.startSize.height
    Object.assign(evt.edges, this.edgeFlags)
    return evt
  }

  setSize(width: number, height: number): void {
    this.currentSize.width = width
    this.currentSize.height = height
    this.element.style.width = `${width}px`
    this.element.style.height = `${height}px`
  }

  getSize(): { width: number; height: number } {
    return { ...this.currentSize }
  }

  /** Update resize options in place. Safe mid-interaction: limits apply from the next move. */
  updateOptions(partial: Partial<ResizeOptions>): void {
    super.updateOptions(partial)
    this.options.threshold = 0
    Object.assign(this.resizeOptions, partial)
    if (partial.square) this.resizeOptions.aspectRatio = 1
  }

  destroy(): void {
    super.destroy()
    this.bound?.abort()
    this.dragBinding?.abort()
    this.element.style.cursor = this.hovering ? this.idleCursor : ''
    this.element.style.willChange = ''
  }
}

// Factory function
export function resizable(element: HTMLElement | string, options?: ResizeOptions): Resizable {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element

  if (!el) throw new Error(`Element not found: ${element}`)

  return new Resizable(el, options)
}

export default resizable
