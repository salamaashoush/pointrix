// Dropzone system for drag-and-drop interactions

import type { DragEvent } from './drag'
import { find, listen, mark, safely } from './dom'
import { drops } from './drops'
import { setDropzoneAttrs, clearDropzoneAttrs } from './aria'

export interface DropEvent {
  target: HTMLElement
  draggable: HTMLElement
  dragEvent?: DragEvent
  overlap: number
}

export interface DropzoneOptions {
  accept?: string | ((draggable: HTMLElement) => boolean)
  overlap?: 'pointer' | 'center' | number
  activeClass?: string
  hoverClass?: string
  /** Enable ARIA attributes (default: true) */
  aria?: boolean
  /**
   * Custom geometry resolver — replaces `getBoundingClientRect()` for the
   * zone's own element. Pair with a draggable's own rectChecker to drive
   * the full drag/drop cycle off custom geometry (SVG, canvas, virtualized).
   */
  rectChecker?: (element: HTMLElement) => DOMRect
  onActivate?: (event: DropEvent) => void
  onDeactivate?: (event: DropEvent) => void
  onDragEnter?: (event: DropEvent) => void
  onDragLeave?: (event: DropEvent) => void
  onDragOver?: (event: DropEvent) => void
  onDrop?: (event: DropEvent) => void
  /** Destroy the zone when this signal aborts. */
  signal?: AbortSignal
}

interface Point {
  x: number
  y: number
}

function rectContainsPoint(rect: DOMRect, point: Point): boolean {
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
}

function computeOverlapRatio(draggableRect: DOMRect, dropzoneRect: DOMRect): number {
  const overlapX = Math.max(
    0,
    Math.min(draggableRect.right, dropzoneRect.right) - Math.max(draggableRect.left, dropzoneRect.left),
  )
  const overlapY = Math.max(
    0,
    Math.min(draggableRect.bottom, dropzoneRect.bottom) - Math.max(draggableRect.top, dropzoneRect.top),
  )
  const overlapArea = overlapX * overlapY
  const draggableArea = draggableRect.width * draggableRect.height

  return draggableArea > 0 ? overlapArea / draggableArea : 0
}

export class Dropzone {
  readonly element: HTMLElement
  _options: DropzoneOptions
  /** Several fingers can each drag something. */
  _over = new Set<HTMLElement>()
  _active = new Set<HTMLElement>()
  _enabled = true
  _signal: AbortController | undefined
  /**
   * Cached dropzone rect while a drag is active. getBoundingClientRect is a
   * forced-sync-layout operation; with N zones it dominates drag-frame cost.
   * The manager refreshes this at drag-start and when the page scrolls/resizes.
   */
  _cachedRect: DOMRect | null = null

  get enabled(): boolean {
    return this._enabled
  }
  set enabled(value: boolean) {
    this._enabled = value
  }

  constructor(element: HTMLElement, options: DropzoneOptions = {}) {
    this.element = element
    this._options = { overlap: 'pointer', aria: true, ...options }
    drops.manager = DropzoneManager
    DropzoneManager.register(this)
    if (this._options.aria !== false) {
      setDropzoneAttrs(element)
    }
    if (options.signal?.aborted) this.destroy()
    else if (options.signal) this._signal = listen(options.signal, { abort: () => this.destroy() })
  }

  get isOver(): boolean {
    return this._over.size > 0
  }

  get isActive(): boolean {
    return this._active.size > 0
  }

  accepts(draggableEl: HTMLElement): boolean {
    if (!this._enabled) return false
    const { accept } = this._options
    if (!accept) return true
    if (typeof accept === 'function') return accept(draggableEl)
    return draggableEl.matches(accept)
  }

  /** Cache/refresh the rect. Called by DropzoneManager at drag start and on scroll. */
  refreshRect(): void {
    this._cachedRect = this._options.rectChecker
      ? this._options.rectChecker(this.element)
      : this.element.getBoundingClientRect()
  }

  /** Clear the cached rect after a drag ends. */
  clearRect(): void {
    this._cachedRect = null
  }

  /**
   * Compute overlap with a draggable. Uses the cached dropzone rect when set
   * (during drag). Accepts an optional pre-measured draggable rect to avoid
   * duplicate getBoundingClientRect calls when multiple zones need it.
   */
  checkOverlap(draggableEl: HTMLElement, pointerPos: Point, draggableRect?: DOMRect): number {
    const dropRect =
      this._cachedRect ??
      (this._options.rectChecker ? this._options.rectChecker(this.element) : this.element.getBoundingClientRect())
    const mode = this._options.overlap ?? 'pointer'

    if (mode === 'pointer') {
      return rectContainsPoint(dropRect, pointerPos) ? 1 : 0
    }

    // If the caller supplied a rect (Draggable does via its own rectChecker),
    // use it. Otherwise fall back to measuring the draggable directly.
    const dragRect = draggableRect ?? draggableEl.getBoundingClientRect()

    if (mode === 'center') {
      const cx = dragRect.left + dragRect.width / 2
      const cy = dragRect.top + dragRect.height / 2
      return rectContainsPoint(dropRect, { x: cx, y: cy }) ? 1 : 0
    }

    // Numeric threshold mode
    const ratio = computeOverlapRatio(dragRect, dropRect)
    return ratio >= (mode as number) ? ratio : 0
  }

  activate(draggableEl: HTMLElement) {
    if (this._active.has(draggableEl)) return
    this._active.add(draggableEl)

    mark(this.element, this._options.activeClass, true)
    if (this._options.aria !== false) {
      setDropzoneAttrs(this.element, true)
    }

    this._options.onActivate?.(this._createEvent(draggableEl, 0))
  }

  deactivate(draggableEl: HTMLElement) {
    if (!this._active.has(draggableEl)) return

    safely(() => this.leave(draggableEl))
    this._active.delete(draggableEl)

    if (!this.isActive) mark(this.element, this._options.activeClass, false)
    if (this._options.aria !== false && !this.isActive) {
      setDropzoneAttrs(this.element, false)
    }

    this._options.onDeactivate?.(this._createEvent(draggableEl, 0))
  }

  enter(draggableEl: HTMLElement, overlap: number, dragEvent?: DragEvent) {
    if (this._over.has(draggableEl)) return
    this._over.add(draggableEl)

    mark(this.element, this._options.hoverClass, true)

    this._options.onDragEnter?.(this._createEvent(draggableEl, overlap, dragEvent))
  }

  leave(draggableEl: HTMLElement, dragEvent?: DragEvent) {
    if (!this._over.delete(draggableEl)) return

    if (!this.isOver) mark(this.element, this._options.hoverClass, false)

    this._options.onDragLeave?.(this._createEvent(draggableEl, 0, dragEvent))
  }

  over(draggableEl: HTMLElement, overlap: number, dragEvent?: DragEvent) {
    this._options.onDragOver?.(this._createEvent(draggableEl, overlap, dragEvent))
  }

  drop(draggableEl: HTMLElement, overlap: number, dragEvent?: DragEvent) {
    this._options.onDrop?.(this._createEvent(draggableEl, overlap, dragEvent))
  }

  _createEvent(draggableEl: HTMLElement, overlap: number, dragEvent?: DragEvent): DropEvent {
    return {
      target: this.element,
      draggable: draggableEl,
      dragEvent,
      overlap,
    }
  }

  updateOptions(options: Partial<DropzoneOptions>) {
    const { activeClass, hoverClass } = this._options
    this._options = { ...this._options, ...options }
    // Swap a class that is on the element now, or nothing would ever take it off.
    const swap = (on: boolean, from?: string, to?: string) => {
      if (!on || from === to) return
      mark(this.element, from, false)
      mark(this.element, to, true)
    }
    swap(this.isActive, activeClass, this._options.activeClass)
    swap(this.isOver, hoverClass, this._options.hoverClass)
    if ('aria' in options) (options.aria === false ? clearDropzoneAttrs : setDropzoneAttrs)(this.element)
  }

  destroy() {
    this._signal?.abort()
    this._over.clear()
    this._active.clear()

    mark(this.element, this._options.activeClass, false)
    mark(this.element, this._options.hoverClass, false)

    if (this._options.aria !== false) {
      clearDropzoneAttrs(this.element)
    }

    DropzoneManager.unregister(this)
  }
}

class DropzoneManagerSingleton {
  _zones = new Set<Dropzone>()
  _drags = new Set<HTMLElement>()
  /** Zones that appeared during a drag. */
  _late = new Set<Dropzone>()
  _listening: AbortController | undefined

  register(zone: Dropzone) {
    this._zones.add(zone)
    if (this._drags.size) this._late.add(zone)
  }

  unregister(zone: Dropzone) {
    this._zones.delete(zone)
    this._late.delete(zone)
  }

  /** Re-measure every active zone's rect. Called on scroll/resize during a drag. */
  _refreshRects(): void {
    for (const zone of this._zones) {
      if (zone.isActive) zone.refreshRect()
    }
  }

  onDragStart(draggableEl: HTMLElement) {
    this._drags.add(draggableEl)
    for (const zone of this._zones) this._activate(zone, draggableEl)
    // Start listening only once per session, even with nested drags
    // (e.g. multi-touch). Use capture + passive for perf.
    if (this._listening || !this._drags.size) return
    const refresh = () => this._refreshRects()
    this._listening = listen(
      window,
      { scroll: refresh, resize: refresh, transitionend: refresh, animationend: refresh },
      { passive: true, capture: true },
    )
  }

  _activate(zone: Dropzone, draggableEl: HTMLElement) {
    // A callback of an earlier zone may have ended the drag.
    if (!this._drags.has(draggableEl) || !zone.accepts(draggableEl)) return
    safely(() => zone.activate(draggableEl))
    zone.refreshRect()
  }

  onDragMove(
    draggableEl: HTMLElement,
    pointerPos: Point,
    dragEvent?: DragEvent,
    /**
     * Optional rect provider for the draggable. Draggables pass this so a
     * `rectChecker` on the draggable side also governs dropzone hit testing.
     */
    getDraggableRect?: () => DOMRect,
  ) {
    if (!this._drags.has(draggableEl)) this.onDragStart(draggableEl)
    for (const zone of this._late) {
      this._late.delete(zone)
      for (const el of this._drags) this._activate(zone, el)
    }

    // Measure the draggable's rect once for this frame — multiple zones in
    // 'center' or ratio mode would otherwise each call getBoundingClientRect
    // on the same element.
    let dragRect: DOMRect | undefined
    let needsDragRect = false
    for (const zone of this._zones) {
      if (!zone._active.has(draggableEl)) continue
      const mode = zone._options.overlap ?? 'pointer'
      if (mode !== 'pointer') {
        needsDragRect = true
        break
      }
    }
    if (needsDragRect) {
      dragRect = getDraggableRect ? getDraggableRect() : draggableEl.getBoundingClientRect()
    }

    for (const zone of this._zones) {
      if (!zone._active.has(draggableEl)) continue

      safely(() => {
        const overlap = zone.enabled ? zone.checkOverlap(draggableEl, pointerPos, dragRect) : 0
        if (!overlap) {
          zone.leave(draggableEl, dragEvent)
          return
        }
        zone.enter(draggableEl, overlap, dragEvent)
        zone.over(draggableEl, overlap, dragEvent)
      })
    }
  }

  /** End a drag that was cancelled: zones are left and deactivated, nothing is dropped. */
  onDragCancel(draggableEl: HTMLElement) {
    this._finish(draggableEl)
  }

  onDragEnd(draggableEl: HTMLElement, pointerPos: Point, dragEvent?: DragEvent, getDraggableRect?: () => DOMRect) {
    // The layout may have changed since the last move.
    this._refreshRects()
    this.onDragMove(draggableEl, pointerPos, dragEvent, getDraggableRect)
    this._finish(draggableEl, (zone) => {
      const overlap = zone.checkOverlap(draggableEl, pointerPos, getDraggableRect?.())
      zone.drop(draggableEl, overlap > 0 ? overlap : 1, dragEvent)
    })
  }

  _finish(draggableEl: HTMLElement, drop?: (zone: Dropzone) => void) {
    this._drags.delete(draggableEl)
    for (const zone of this._zones) {
      if (!zone._active.has(draggableEl)) continue

      safely(() => zone._over.has(draggableEl) && drop?.(zone))
      safely(() => zone.deactivate(draggableEl))
      if (!zone.isActive) zone.clearRect()
    }
    if (this._drags.size) return
    this._late.clear()
    this._listening?.abort()
    this._listening = undefined
  }

  getActiveZones(): Dropzone[] {
    const result: Dropzone[] = []
    for (const zone of this._zones) {
      if (zone.isActive) result.push(zone)
    }
    return result
  }

  getHoveredZones(): Dropzone[] {
    const result: Dropzone[] = []
    for (const zone of this._zones) {
      if (zone.isOver) result.push(zone)
    }
    return result
  }
}

export const DropzoneManager = new DropzoneManagerSingleton()

/** Make an element a drop zone, given itself or by selector. */
export function dropzone(element: HTMLElement | string, options?: DropzoneOptions): Dropzone {
  return new Dropzone(find(element), options)
}

export default dropzone
