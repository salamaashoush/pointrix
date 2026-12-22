// Sorting lists of which only the rows in view are in the page

import {
  announce,
  clearSortableContainerAttrs,
  clearSortableItemAttrs,
  getMessages,
  setDraggingAttrs,
  setSortableContainerAttrs,
  setSortableItemAttrs,
} from './aria'
import { clamp, find, inHandle, isGrip, keyAction, listen, mark, safely, stop } from './dom'
import type { Keys } from './dom'
import { AutoScrollModifier } from './modifiers/auto-scroll'
import type { AutoScrollOptions } from './modifiers/auto-scroll'
import { Pointrix, styleSurface } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { overlay as makeOverlay } from './overlay'
import type { Overlay, Preview } from './overlay'
import { OVERLAY } from './overlay-class'
import { prefersReducedMotion } from './types'
import type { ModifierContext } from './types'

type Inherited = 'threshold' | 'holdDelay' | 'touchAction' | 'ignoreFrom' | 'allowFrom' | 'signal'

export interface VirtualSortEvent {
  oldIndex: number
  newIndex: number
}

export interface VirtualSortableOptions extends Pick<PointrixOptions, Inherited> {
  /** How many rows the whole list has. */
  count: number | (() => number)
  /** The height of a row in pixels, or the width with `axis: 'x'`. */
  size: number | ((index: number) => number)
  /** Between two rows (default 0). */
  gap?: number
  axis?: 'x' | 'y'
  /** The place of a row element in the whole list (default its `data-index`). */
  index?: (row: HTMLElement) => number
  /** Selector of what a row is dragged by (default all of it). */
  handle?: string
  /** Added to the row that is dragged, in the list. */
  dragClass?: string
  /** What follows the pointer. Default: a copy of the row. */
  overlay?: Overlay
  animationDuration?: number
  autoScroll?: boolean | AutoScrollOptions
  keyboard?: boolean | { keys?: Keys }
  aria?: boolean
  /** Bring a row into view while sorting with keys. Default: scrolls the list by the sizes it knows. */
  scrollTo?: (index: number) => void
  onSortStart?: (event: { index: number }) => void
  /** The place it would go to changed. */
  onSort?: (event: VirtualSortEvent) => void
  /** Move it in your data, and render. */
  onSortEnd?: (event: VirtualSortEvent) => void
  onSortCancel?: (index: number) => void
}

interface Sort {
  from: number
  to: number
  /** Where every row begins, and the end of the last. */
  starts: (index: number) => number
  size: number
  /** Where the pointer was in the list. */
  grip: number
  label: string
}

/** Rows that we moved, with what they were given and the styles to give back. */
interface Moved {
  index: number
  by: number
  translate: string
  transition: string
}

export class VirtualSortable extends Pointrix {
  readonly container: HTMLElement
  _list: VirtualSortableOptions
  _sort: Sort | null = null
  _known = new Map<HTMLElement, number>()
  _shifted = new Map<HTMLElement, Moved>()
  _pressed: HTMLElement | null = null
  _preview: Preview | undefined
  _scroller: AutoScrollModifier | null = null
  _context = {} as ModifierContext
  _keys: AbortController
  _during: AbortController | undefined
  _watcher: MutationObserver

  constructor(container: HTMLElement, options: VirtualSortableOptions) {
    if (!options.handle) options = { holdDelay: { touch: 250 }, touchAction: 'manipulation', ...options }
    super(container, options, false)
    this.container = container
    this._list = { ...options }
    this.priority = 5
    this._maxPointers = 1
    if (this._aria) setSortableContainerAttrs(container)
    this._keys = listen(container, { keydown: (e) => this._keyDown(e) })
    this._watcher = new MutationObserver(() => {
      this.refresh()
      // Rows that came while scrolling have to make room as well.
      if (this._sort) this._shift()
    })
    this._watcher.observe(container, { childList: true, subtree: true, attributeFilter: ['data-index'] })
    this.refresh()
  }

  get _aria(): boolean {
    return this._list.aria !== false
  }
  get _count(): number {
    const { count } = this._list
    return typeof count === 'function' ? count() : count
  }
  get _side(): 'x' | 'y' {
    return this._list.axis ?? 'y'
  }

  _indexOf(row: HTMLElement): number {
    const { index } = this._list
    return index ? index(row) : Number(row.dataset.index ?? NaN)
  }

  _rows(): HTMLElement[] {
    const { index } = this._list
    const all = index ? this.container.children : this.container.querySelectorAll('[data-index]')
    return ([...all] as HTMLElement[]).filter((el) => !el.classList.contains(OVERLAY) && this._indexOf(el) >= 0)
  }

  /** Look at the rows again. New ones, and other numbers in `data-index`, are noticed without it. */
  refresh(): void {
    const { handle, touchAction, keyboard } = this._list
    const rows = this._rows()
    const count = this._count
    for (const el of rows) {
      const i = this._indexOf(el)
      const was = this._known.get(el)
      const isNew = was === undefined
      if (isNew) {
        styleSurface(el, touchAction)
        if (!handle) el.style.cursor = 'grab'
      }
      if (was !== i && this._aria)
        setSortableItemAttrs(el, i, count, isNew, isNew && keyboard !== false && isGrip(el, el, handle))
      this._known.set(el, i)
    }
    if (this._known.size === rows.length) return
    const kept = new Set(rows)
    for (const el of this._known.keys()) if (!kept.has(el)) this._forget(el)
  }

  _forget(el: HTMLElement): void {
    this._known.delete(el)
    this._giveBack(el)
    styleSurface(el)
    el.style.cursor = ''
    if (this._aria) clearSortableItemAttrs(el)
  }

  _rowOf(target: EventTarget | null): HTMLElement | null {
    let el = target as HTMLElement | null
    while (el && !this._known.has(el)) el = el === this.container ? null : el.parentElement
    return el
  }

  _rowAt(index: number): HTMLElement | undefined {
    for (const [el, i] of this._known) if (i === index) return el
    return undefined
  }

  _wants(e: PointerEvent): boolean {
    this._pressed = this._rowOf(e.target)
    return !!this._pressed && inHandle(e.target as Element, this._pressed, this._list.handle)
  }

  _grip(): HTMLElement {
    return this._pressed!
  }

  _findStarts(): (index: number) => number {
    const { size, gap = 0 } = this._list
    if (typeof size === 'number') return (i) => i * (size + gap)
    const starts = new Float64Array(this._count + 1)
    for (let i = 0; i < starts.length - 1; i++) starts[i + 1] = starts[i] + size(i) + gap
    return (i) => starts[i]
  }

  /** Where a place on the screen is in the list, however far that has scrolled. */
  _along(at: number): number {
    const el = this.container
    const box = el.getBoundingClientRect()
    if (this._side === 'x') {
      const scale = box.width / el.offsetWidth || 1
      const way = getComputedStyle(el).direction === 'rtl' ? -1 : 1
      return (way * (at - (way > 0 ? box.left : box.right))) / scale + way * el.scrollLeft
    }
    return (at - box.top) / (box.height / el.offsetHeight || 1) + el.scrollTop
  }

  _onStart(e: InteractionEvent): void {
    const row = this._pressed!
    const from = this._indexOf(row)
    const starts = this._findStarts()
    const { gap = 0, dragClass = 'sortable-dragging', overlay = makeOverlay(), autoScroll = true } = this._list
    const label = row.getAttribute('aria-label') || row.textContent?.trim() || getMessages().item(from + 1)
    this._sort = {
      from,
      to: from,
      starts,
      size: starts(from + 1) - starts(from) - gap,
      grip: this._along(e.pointers[0].start[this._side]),
      label,
    }
    mark(row, dragClass, true)
    if (this._aria) {
      setDraggingAttrs(row, true)
      announce(getMessages().pickedUp(label, from + 1, this._count), this.container)
    }
    safely(() => this._list.onSortStart?.({ index: from }))
    const again = () => this._invalidate()
    // Keys go on also when the row that had the focus has left the page.
    this._during = listen(
      document,
      { scroll: again, ...(this._virtual && { keydown: (k) => this._keyDown(k), pointerdown: () => this.release() }) },
      { capture: true },
    )
    if (this._virtual) return
    // So that events do not end with a row that is taken away under the finger.
    safely(() => this.container.setPointerCapture?.(e.pointers[0].id))
    this._preview = overlay(row, '')
    this._scroller = autoScroll ? new AutoScrollModifier(autoScroll === true ? {} : autoScroll) : null
    this._context = {
      element: row,
      position: { x: 0, y: 0 },
      startPosition: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      onScroll: () => {
        this._invalidate()
        this._flush()
      },
    }
    this._scroller?.onStart(this._context)
  }

  _onMove(e: InteractionEvent): void {
    const s = this._sort
    if (!s || this._virtual) return
    const side = this._side
    const { current, total } = e.pointers[0]
    this._preview?.move(side === 'x' ? total.x : 0, side === 'y' ? total.y : 0)
    this._context.pointer = current
    this._scroller?.modify(this._context)
    const middle = s.starts(s.from) + s.size / 2 + this._along(current[side]) - s.grip
    // The first row whose middle lies further on. Only a few are asked, however long the list is.
    const { gap = 0 } = this._list
    let low = 0
    let high = this._count
    while (low < high) {
      const half = (low + high) >> 1
      // Level with a row is in its place, from either side.
      const slack = half > s.from ? 0.5 : -0.5
      if ((s.starts(half) + s.starts(half + 1) - gap) / 2 < middle + slack) low = half + 1
      else high = half
    }
    this._setTo(low > s.from ? low - 1 : low)
  }

  _setTo(index: number): void {
    const s = this._sort!
    const to = clamp(index, 0, this._count - 1)
    if (to === s.to) return
    s.to = to
    this._shift()
    safely(() => this._list.onSort?.({ oldIndex: s.from, newIndex: to }))
    if (this._aria) announce(getMessages().movedTo(to + 1, this._count), this.container)
  }

  /** How far a row is from its place while the dragged one is at another. */
  _offset(i: number): number {
    const { from, to, starts, size } = this._sort!
    const { gap = 0 } = this._list
    if (i === from) return (to > from ? starts(to + 1) - gap - size : starts(to)) - starts(from)
    if (i > from && i <= to) return -size - gap
    return i < from && i >= to ? size + gap : 0
  }

  /** Make room among the rows that are there. `translate` leaves the `transform` that placed them alone. */
  _shift(): void {
    const { animationDuration = 200 } = this._list
    const duration = prefersReducedMotion() ? 0 : animationDuration
    const way = this._side === 'x' && getComputedStyle(this.container).direction === 'rtl' ? -1 : 1
    for (const [el, index] of this._known) {
      const by = this._offset(index) * way
      let m = this._shifted.get(el)
      if (!m) {
        if (!by) continue
        const { translate, transition } = el.style
        this._shifted.set(el, (m = { index: -1, by: 0, translate, transition }))
      }
      if (m.by === by && m.index === index) continue
      // One that was just made, or shows another row now, is there at once.
      const same = m.index === index || (m.index < 0 && !this._scrolling)
      el.style.transition = same && duration ? `translate ${duration}ms cubic-bezier(0.25, 1, 0.5, 1)` : 'none'
      el.style.translate = this._side === 'x' ? `${by}px 0` : `0 ${by}px`
      Object.assign(m, { index, by })
    }
  }

  /** Whether rows are changing because the list scrolls, and not because the target did. */
  get _scrolling(): boolean {
    return !!this._scroller?._frame
  }

  _giveBack(el: HTMLElement): void {
    const m = this._shifted.get(el)
    if (!m) return
    this._shifted.delete(el)
    el.style.transition = 'none'
    el.style.translate = m.translate
    void getComputedStyle(el).translate
    el.style.transition = m.transition
  }

  _onEnd(e: InteractionEvent): void {
    const s = this._sort
    if (!s) return
    const { dragClass = 'sortable-dragging', onSortEnd, onSortCancel } = this._list
    const { from, to, label } = s
    const keys = e.input === 'keyboard'
    this._scroller?.onEnd()
    this._scroller = null
    this._during?.abort()
    this._sort = null
    // Another element may show the row by now.
    for (const el of new Set([this._pressed!, this._rowAt(from) ?? this._pressed!])) {
      mark(el, dragClass, false)
      if (this._aria) setDraggingAttrs(el, false)
    }
    const preview = this._preview
    this._preview = undefined
    for (const el of this._shifted.keys()) this._giveBack(el)
    const count = this._count
    if (e.cancelled) safely(() => onSortCancel?.(from))
    else safely(() => onSortEnd?.({ oldIndex: from, newIndex: to }))
    if (this._aria) {
      const { dragCancelled, dropped } = getMessages()
      announce(e.cancelled ? dragCancelled : dropped(label, to + 1, count), this.container)
    }
    // Frameworks have rendered the new order by the next frame.
    requestAnimationFrame(() => {
      if (!this._destroyed) this.refresh()
      const row = this._destroyed ? undefined : this._rowAt(e.cancelled ? from : to)
      preview?.end(row ?? null)
      if (keys) row?.focus({ preventScroll: true })
    })
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._aria, handle } = this._list
    const action = keyboard && this._enabled && keyAction(e, keyboard)
    if (!action) {
      if (this._sort && this._virtual && e.key === 'Tab') this.release()
      return
    }
    const s = this._sort
    if (!s) {
      const row = this._rowOf(e.target)
      if (action !== 'toggle' || !row || !isGrip(e.target as Element, row, handle)) return
      stop(e)
      if (!e.repeat) this.grab(row)
      return
    }
    if (!this._virtual) return
    stop(e)
    if (action === 'toggle') {
      if (!e.repeat) this.release()
    } else if (action === 'cancel') this.cancel(true)
    else {
      const [x, y] = action
      const by = this._side === 'y' ? y : getComputedStyle(this.container).direction === 'rtl' ? -x : x
      if (!by) return
      this._setTo(s.to + by)
      this._reveal(s.to)
    }
  }

  _reveal(index: number): void {
    const { scrollTo } = this._list
    if (scrollTo) {
      scrollTo(index)
      return
    }
    const s = this._sort!
    const flat = this._side === 'x'
    let scroller: HTMLElement | null = this.container
    while (scroller) {
      const { overflowX, overflowY } = getComputedStyle(scroller)
      if (/auto|scroll/.test(flat ? overflowX : overflowY)) break
      scroller = scroller.parentElement
    }
    const box = scroller?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight)
    const rtl = flat && getComputedStyle(this.container).direction === 'rtl'
    const low = this._along(flat ? (rtl ? box.right : box.left) : box.top)
    const high = this._along(flat ? (rtl ? box.left : box.right) : box.bottom)
    const start = s.starts(s.from) + this._offset(s.from)
    const by = start < low ? start - low : start + s.size > high ? start + s.size - high : 0
    if (by) (scroller ?? document.scrollingElement!).scrollBy(flat ? { left: rtl ? -by : by } : { top: by })
  }

  /** Pick a row up without a pointer. Arrow keys then move it. */
  grab(row: HTMLElement | null = null): boolean {
    if (this._sort || !row || !this._known.has(row)) return false
    this._pressed = row
    return super.grab()
  }

  /** Move what `grab` picked up, in screen pixels: each time half a row is passed, by one. */
  moveBy(dx: number, dy: number): void {
    const s = this._sort
    if (!s || !this._virtual) return
    this._sum += this._side === 'x' ? dx : dy
    const step = s.size + (this._list.gap ?? 0)
    const by = Math.trunc(this._sum / step)
    if (!by) return
    this._sum -= by * step
    this._setTo(s.to + by)
    this._reveal(s.to)
  }
  _sum = 0

  updateOptions(partial: Partial<VirtualSortableOptions>): void {
    super.updateOptions(partial)
    const rebuild = ['handle', 'aria', 'touchAction', 'index'].some((k) => k in partial)
    if (rebuild) for (const el of this._known.keys()) this._forget(el)
    Object.assign(this._list, partial)
    if ('aria' in partial) (this._aria ? setSortableContainerAttrs : clearSortableContainerAttrs)(this.container)
    if (rebuild || 'count' in partial) this.refresh()
  }

  destroy(): void {
    this.cancel(true)
    super.destroy()
    this._during?.abort()
    this._keys.abort()
    this._watcher.disconnect()
    for (const el of this._known.keys()) this._forget(el)
    if (this._aria) clearSortableContainerAttrs(this.container)
  }
}

/**
 * Sort a list of any length that keeps only the rows in view in the page, by your own code or a library for
 * virtual lists. The rows need their place in the list as `data-index`.
 */
export function virtualSortable(container: HTMLElement | string, options: VirtualSortableOptions): VirtualSortable {
  return new VirtualSortable(find(container), options)
}

export default virtualSortable
