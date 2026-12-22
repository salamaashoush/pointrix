// Dropzone system for drag-and-drop interactions

import type { DragEvent } from './drag'
import { find, listen, mark, safely } from './dom'
import { drops } from './drops'
import { announce, clearDropzoneAttrs, getMessages, setDropzoneAttrs, zoneName } from './aria'
import { notify } from './nano'
import { toTop, visibleBox } from './visible'
import type { Box } from './visible'

export interface DropEvent {
  target: HTMLElement
  draggable: HTMLElement
  /** The `data` option of what is dragged. */
  data: unknown
  /** Missing when an item of a `Sortable` is dragged. */
  dragEvent?: DragEvent
  overlap: number
  /**
   * Turn this drag away. The zone is left, and gets nothing more until the
   * draggable has been somewhere else. In `onActivate` it counts for the whole
   * drag, and in `onDrop` the drop does not count.
   */
  reject(): void
}

export type Direction = 'up' | 'down' | 'left' | 'right'

/** What an `overlap` function can go by. All of it in the same coordinates. */
export interface Overlap {
  pointer: Point
  /** The dragged element, or its overlay. */
  draggable: Box
  /** The visible part of the zone. */
  zone: Box
  /** Where the pointer is going. It stays when the pointer rests, and is null until it has moved a little. */
  direction: Direction | null
  draggableElement: HTMLElement
  zoneElement: HTMLElement
}

export interface DropzoneOptions {
  /** Which draggables can be dropped: a selector, or a function that also gets their `data`. */
  accept?: string | ((draggable: HTMLElement, data: unknown) => boolean)
  /**
   * When a draggable is over the zone: with the pointer (default), with its
   * centre, with at least this share of its area, or whenever a function
   * returns more than 0. Among zones with a function, the highest number wins.
   */
  overlap?: 'pointer' | 'center' | number | ((overlap: Overlap) => number)
  /**
   * Only one zone gets a drop. Of several under the pointer the highest
   * priority wins (default 0), then the innermost, then the later in the page.
   */
  priority?: number
  activeClass?: string
  hoverClass?: string
  /** Enable ARIA attributes and announcements (default: true) */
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

const centre = (b: Box): Point => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 })
const near = (distance: number) => 1 / (1 + distance)
/** Less than this is a hand that trembles, and no change of direction. */
const TREMBLE = 4

/** An `overlap` that always picks the zone whose centre is nearest, even when none is touched. */
export function closestCenter({ draggable, zone }: Overlap): number {
  const a = centre(draggable)
  const b = centre(zone)
  return near(Math.hypot(a.x - b.x, a.y - b.y))
}

/** An `overlap` that always picks the zone whose corners are nearest, which suits zones of very different sizes. */
export function closestCorners({ draggable: a, zone: b }: Overlap): number {
  let sum = 0
  for (const x of ['left', 'right'] as const)
    for (const y of ['top', 'bottom'] as const) sum += Math.hypot(a[x] - b[x], a[y] - b[y])
  return near(sum / 4)
}

/** An `overlap` that always picks the zone whose centre is nearest to the pointer, wherever the element is held. */
export function pointerDistance({ pointer, zone }: Overlap): number {
  const { x, y } = centre(zone)
  return near(Math.hypot(pointer.x - x, pointer.y - y))
}

/**
 * An `overlap` that picks the smallest zone under the pointer. When there is none, it picks the one nearest to the
 * pointer that the element touches.
 */
export function pointerFirst({ pointer: { x, y }, draggable, zone }: Overlap): number {
  // Always more than what a zone gets that is only touched.
  if (rectContainsPoint(zone, { x, y })) return 1 + near(zone.width * zone.height)
  if (!computeOverlapRatio(draggable, zone)) return 0
  return near(Math.hypot(Math.max(zone.left - x, 0, x - zone.right), Math.max(zone.top - y, 0, y - zone.bottom)))
}

/**
 * An `overlap` that picks the nearest zone in the direction of the drag, and none that the centre of the element has
 * passed. Until there is a direction it is `pointerFirst`.
 */
export function directionBiased(overlap: Overlap): number {
  const { direction, draggable, zone } = overlap
  if (!direction) return pointerFirst(overlap)
  const { x, y } = centre(draggable)
  const ahead = {
    up: zone.top <= y,
    down: zone.bottom >= y,
    left: zone.left <= x,
    right: zone.right >= x,
  }[direction]
  return ahead ? closestCenter(overlap) : 0
}

function rectContainsPoint(rect: Box, point: Point): boolean {
  return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
}

function computeOverlapRatio(draggableRect: Box, dropzoneRect: Box): number {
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
  _cachedRect: Box | null = null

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

  accepts(draggableEl: HTMLElement, data?: unknown): boolean {
    if (!this._enabled) return false
    const { accept } = this._options
    if (!accept) return true
    if (typeof accept === 'function') return accept(draggableEl, data)
    return draggableEl.matches(accept)
  }

  /** Cache/refresh the rect. Called by DropzoneManager at drag start and on scroll. */
  refreshRect(seen: Map<Element, Box | undefined> = new Map()): void {
    this._cachedRect = this._options.rectChecker?.(this.element) ?? visibleBox(this.element, seen)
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
  checkOverlap(
    draggableEl: HTMLElement,
    pointerPos: Point,
    draggableRect?: Box,
    direction: Direction | null = null,
  ): number {
    if (!this._cachedRect) this.refreshRect()
    const dropRect = this._cachedRect!
    // Not displayed, or clipped away. A function would take it for a place in the corner of the page.
    if (!dropRect.width && !dropRect.height) return 0
    const mode = this._options.overlap ?? 'pointer'

    if (mode === 'pointer') {
      return rectContainsPoint(dropRect, pointerPos) ? 1 : 0
    }

    // If the caller supplied a rect (Draggable does via its own rectChecker),
    // use it. Otherwise fall back to measuring the draggable directly.
    const dragRect = draggableRect ?? draggableEl.getBoundingClientRect()

    if (typeof mode === 'function') {
      const score = mode({
        pointer: pointerPos,
        draggable: dragRect,
        zone: dropRect,
        direction,
        draggableElement: draggableEl,
        zoneElement: this.element,
      })
      return Math.max(0, +score || 0)
    }

    if (mode === 'center') return rectContainsPoint(dropRect, centre(dragRect)) ? 1 : 0

    // Numeric threshold mode
    const ratio = computeOverlapRatio(dragRect, dropRect)
    return ratio >= mode ? ratio : 0
  }

  /** Whether this zone gets the drop rather than another one that is hit too. */
  _beats(other: Dropzone, score: number, otherScore: number): boolean {
    const { overlap, priority = 0 } = this._options
    const { overlap: otherOverlap, priority: otherPriority = 0 } = other._options
    if (priority !== otherPriority) return priority > otherPriority
    if (typeof overlap === 'function' && typeof otherOverlap === 'function' && score !== otherScore)
      return score > otherScore
    // Later in the document is inside, or painted on top.
    const { DOCUMENT_POSITION_FOLLOWING: follows, DOCUMENT_POSITION_DISCONNECTED: apart } = Node
    const position = other.element.compareDocumentPosition(this.element)
    return !(position & apart) && !!(position & follows)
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
      data: DropzoneManager.dataOf(draggableEl),
      dragEvent,
      overlap,
      reject: () => DropzoneManager.reject(this, draggableEl),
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

export interface DragInfo {
  /** Where the pointer was pressed, so that even a single quick move has a direction. */
  start?: Point
  data?: unknown
  /** Say aloud which zone it is over (default true). */
  aria?: boolean
  /** Called when zones have moved, so what is under the pointer may be another one. */
  onMoved?: () => void
}

/** One element that is being dragged. */
interface Drag extends DragInfo {
  zone: Dropzone | null
  score: number
  refused: Set<Dropzone>
  direction: Direction | null
  /** Where the pointer was when the direction was last told. */
  from: Point | undefined
  /** From the element's window to the one zones are measured in. */
  map: ((b: Box) => Box) | undefined
}

class DropzoneManagerSingleton {
  _zones = new Set<Dropzone>()
  _drags = new Map<HTMLElement, Drag>()
  /** Zones that appeared during a drag. */
  _late = new Set<Dropzone>()
  _listening: AbortController[] = []

  register(zone: Dropzone) {
    this._zones.add(zone)
    if (this._drags.size) this._late.add(zone)
  }

  unregister(zone: Dropzone) {
    this._zones.delete(zone)
    this._late.delete(zone)
    for (const drag of this._drags.values()) if (drag.zone === zone) drag.zone = null
  }

  dataOf(draggableEl: HTMLElement): unknown {
    return this._drags.get(draggableEl)?.data
  }

  /** The zone that would get a drop now. */
  zoneOf(draggableEl: HTMLElement): Dropzone | null {
    return this._drags.get(draggableEl)?.zone ?? null
  }

  reject(zone: Dropzone, draggableEl: HTMLElement): void {
    const drag = this._drags.get(draggableEl)
    if (!drag) return
    drag.refused.add(zone)
    if (drag.zone === zone) drag.zone = null
    zone.leave(draggableEl)
  }

  /** Re-measure every active zone's rect. Called on scroll/resize during a drag. */
  _refreshRects(): void {
    const seen = new Map<Element, Box | undefined>()
    for (const zone of this._zones) {
      if (zone.isActive) zone.refreshRect(seen)
    }
  }

  onDragStart(draggableEl: HTMLElement, info: DragInfo = {}) {
    this._drags.set(draggableEl, {
      ...info,
      zone: null,
      score: 0,
      refused: new Set(),
      direction: null,
      from: undefined,
      map: toTop(draggableEl),
    })
    const seen = new Map<Element, Box | undefined>()
    for (const zone of this._zones) this._activate(zone, draggableEl, seen)
    // Start listening only once per session, even with nested drags
    // (e.g. multi-touch). Use capture + passive for perf.
    if (this._listening.length || !this._drags.size) return
    const refresh = () => {
      this._refreshRects()
      for (const drag of this._drags.values()) drag.onMoved?.()
    }
    const views = new Set<Window>([window])
    for (const { element } of this._zones) views.add(element.ownerDocument.defaultView ?? window)
    this._listening = Array.from(views, (view) =>
      listen(
        view,
        { scroll: refresh, resize: refresh, transitionend: refresh, animationend: refresh },
        { passive: true, capture: true },
      ),
    )
  }

  _activate(zone: Dropzone, draggableEl: HTMLElement, seen?: Map<Element, Box | undefined>) {
    // A callback of an earlier zone may have ended the drag.
    const drag = this._drags.get(draggableEl)
    if (!drag || !zone.accepts(draggableEl, drag.data)) return
    safely(() => zone.activate(draggableEl))
    if (drag.refused.has(zone)) safely(() => zone.deactivate(draggableEl))
    else zone.refreshRect(seen)
  }

  /** @param inside a list the draggable is over: zones around it do not count */
  onDragMove(
    draggableEl: HTMLElement,
    pointerPos: Point,
    dragEvent?: DragEvent,
    /**
     * Optional rect provider for the draggable. Draggables pass this so a
     * `rectChecker` on the draggable side also governs dropzone hit testing.
     */
    getDraggableRect: () => Box = () => draggableEl.getBoundingClientRect(),
    inside?: HTMLElement,
  ) {
    if (!this._drags.has(draggableEl)) this.onDragStart(draggableEl)
    for (const zone of this._late) {
      this._late.delete(zone)
      for (const el of this._drags.keys()) this._activate(zone, el)
    }
    const drag = this._drags.get(draggableEl)
    if (!drag) return
    const mapped = ({ x, y }: Point): Point => {
      if (!drag.map) return { x, y }
      const { left, top } = drag.map({ left: x, top: y, right: x, bottom: y, width: 0, height: 0 })
      return { x: left, y: top }
    }
    pointerPos = mapped(pointerPos)

    const { x, y } = pointerPos
    const from = (drag.from ??= drag.start ? mapped(drag.start) : { x, y })
    const [dx, dy] = [x - from.x, y - from.y]
    if (Math.hypot(dx, dy) >= TREMBLE) {
      drag.direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
      drag.from = { x, y }
    }

    // Measured at most once a frame, and only if a zone goes by it.
    let rect: Box | undefined
    let best: Dropzone | null = null
    let bestScore = 0
    for (const zone of this._zones) {
      if (!zone._active.has(draggableEl) || !zone.enabled || (inside && zone.element.contains(inside))) continue
      let score = 0
      safely(() => {
        if ((zone._options.overlap ?? 'pointer') !== 'pointer' && !rect) {
          rect = getDraggableRect()
          rect = drag.map?.(rect) ?? rect
        }
        score = zone.checkOverlap(draggableEl, pointerPos, rect, drag.direction)
      })
      if (!score) drag.refused.delete(zone)
      else if (!drag.refused.has(zone) && (!best || zone._beats(best, score, bestScore))) {
        best = zone
        bestScore = score
      }
    }

    const last = drag.zone
    drag.score = bestScore
    // Any of these may end the drag.
    const goesOn = () => this._drags.get(draggableEl) === drag
    if (best !== last) {
      if (last) safely(() => last.leave(draggableEl, dragEvent))
      if (!goesOn()) return
      drag.zone = best
      if (best) safely(() => best.enter(draggableEl, bestScore, dragEvent))
      if (!goesOn()) return
      notify('onOver', drag.zone?.element ?? null, draggableEl)
      const said = drag.zone ?? last
      if (said && drag.aria !== false && said._options.aria !== false) {
        const { zoneEntered, zoneLeft } = getMessages()
        announce((drag.zone ? zoneEntered : zoneLeft)(zoneName(said.element)), draggableEl)
      }
    }
    if (best && drag.zone === best) safely(() => best.over(draggableEl, bestScore, dragEvent))
  }

  /** End a drag that was cancelled: zones are left and deactivated, nothing is dropped. */
  onDragCancel(draggableEl: HTMLElement) {
    this._finish(draggableEl)
  }

  /** Returns the zone that took the drop, if one did. */
  onDragEnd(
    draggableEl: HTMLElement,
    pointerPos: Point,
    dragEvent?: DragEvent,
    getDraggableRect?: () => Box,
    inside?: HTMLElement,
  ): HTMLElement | null {
    // The layout may have changed since the last move.
    this._refreshRects()
    this.onDragMove(draggableEl, pointerPos, dragEvent, getDraggableRect, inside)
    const drag = this._drags.get(draggableEl)
    const zone = drag?.zone
    if (!drag || !zone) {
      this._finish(draggableEl)
      return null
    }
    safely(() => zone.drop(draggableEl, drag.score, dragEvent))
    const taken = !drag.refused.has(zone)
    if (taken && drag.aria !== false && zone._options.aria !== false)
      announce(getMessages().zoneDropped(zoneName(zone.element)), draggableEl)
    this._finish(draggableEl)
    return taken ? zone.element : null
  }

  _finish(draggableEl: HTMLElement) {
    const drag = this._drags.get(draggableEl)
    // Still there for the last events, which show its data.
    for (const zone of this._zones) {
      if (zone._active.has(draggableEl)) safely(() => zone.deactivate(draggableEl))
      if (!zone.isActive) zone.clearRect()
    }
    this._drags.delete(draggableEl)
    if (drag?.zone) notify('onOver', null, draggableEl)
    if (this._drags.size) return
    this._late.clear()
    for (const l of this._listening) l.abort()
    this._listening = []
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
