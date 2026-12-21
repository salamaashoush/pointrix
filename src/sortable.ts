// Sortable lists and grids, with transfers between containers that share a `group`

import { Draggable } from './drag'
import type { DragEvent } from './drag'
import { prefersReducedMotion } from './types'
import type { Modifier } from './types'
import { autoScroll } from './modifiers/auto-scroll'
import type { AutoScrollOptions } from './modifiers/auto-scroll'
import {
  setSortableItemAttrs,
  clearSortableItemAttrs,
  setSortableContainerAttrs,
  clearSortableContainerAttrs,
  setDraggingAttrs,
  announce,
  getMessages,
} from './aria'

export interface SortableOptions {
  /** Enable ARIA attributes for accessibility (default: true) */
  aria?: boolean
  /** CSS selector for draggable items within the container (default: direct children) */
  items?: string
  /** 'y' for vertical lists (default), 'x' for horizontal ones, 'xy' for grids and wrapping rows */
  axis?: 'x' | 'y' | 'xy'
  /** CSS selector for drag handle within each item (optional) */
  handle?: string
  /** Animation duration in ms for items shifting out of the way (default: 200) */
  animationDuration?: number
  /** CSS class added to the item being dragged */
  dragClass?: string
  /** CSS class added to a container when a grouped item hovers over it */
  hoverClass?: string
  /** z-index applied to the item being dragged (default: '9999'). Pass '' to skip. */
  dragZIndex?: string
  /**
   * Custom geometry resolver. When set, every rect measurement inside the
   * sortable — container rect, item positions during drag, placeholder
   * sizing — routes through this function instead of
   * `element.getBoundingClientRect()`.
   *
   * The same resolver is inherited by each item's Draggable, so drag bounds
   * and dropzone hit-testing stay consistent.
   */
  rectChecker?: (element: HTMLElement) => DOMRect
  /**
   * Group name — sortables with the same group can exchange items.
   * Items can be dragged between any sortables sharing the same group name.
   */
  group?: string
  /**
   * Optional mapper from item element to a stable string id.
   *
   * When set, `SortEvent.oldId` / `newId` and `SortTransferEvent.itemId` are
   * populated — useful for React/Vue apps that drive their state by id and
   * don't want to map DOM elements back to their data model.
   *
   * Defaults to reading `data-sortable-id` or the element's `id` attribute.
   */
  id?: (el: HTMLElement) => string
  /**
   * Move the elements when an item is dropped (default true). Set it to false
   * when a framework renders the list from state: the events report the new
   * order, and you update the state.
   */
  updateDOM?: boolean
  /** Scroll the list and the page while dragging near an edge (default true). */
  autoScroll?: boolean | AutoScrollOptions
  /**
   * Sorting with the keyboard: Space or Enter picks up and drops, arrows
   * move, Escape cancels. On by default unless `aria` is false.
   */
  keyboard?: boolean
  /** Hold time in ms before a drag starts. With `touchAction: 'pan-y'`, a touch list can still scroll. */
  holdDelay?: number
  /** CSS touch-action of the items (default 'none') */
  touchAction?: string
  /** Destroy the sortable when this signal aborts. */
  signal?: AbortSignal
  /** Called when order changes during drag (within same container) */
  onSort?: (event: SortEvent) => void
  /** Called when drag ends and order is finalized */
  onSortEnd?: (event: SortEvent) => void
  /** Called when a drag is cancelled and the list goes back to how it was */
  onSortCancel?: (item: HTMLElement) => void
  /** Called when an item is added from another sortable */
  onAdd?: (event: SortTransferEvent) => void
  /** Called when an item is removed to another sortable */
  onRemove?: (event: SortTransferEvent) => void
}

export interface SortEvent {
  item: HTMLElement
  oldIndex: number
  newIndex: number
  items: HTMLElement[]
  /** id of the item at oldIndex — only present when `id` option is set. */
  oldId?: string
  /** id of the item at newIndex — only present when `id` option is set. */
  newId?: string
  /**
   * Current order expressed as ids — only present when `id` option is set.
   * Useful for calling `setState(newOrder.map(id => itemMap[id]))` in React.
   */
  order?: string[]
}

export interface SortTransferEvent {
  item: HTMLElement
  from: Sortable
  to: Sortable
  oldIndex: number
  newIndex: number
  /** id of the transferred item — only present when `id` option is set. */
  itemId?: string
}

const PLACEHOLDER = 'sortable-placeholder'
const EASE = 'cubic-bezier(0.25, 1, 0.5, 1)'
const NATIVE_CONTROLS = 'a[href], button, input, select, textarea, summary'

const groups = new Map<string, Set<Sortable>>()

function siblings(self: Sortable, group: string): Sortable[] {
  const members = groups.get(group)
  return members ? [...members].filter((m) => m !== self) : []
}

type ResolvedOptions = SortableOptions &
  Required<Pick<SortableOptions, 'axis' | 'animationDuration' | 'dragClass' | 'hoverClass' | 'dragZIndex' | 'aria'>>

/** Everything that exists only while an item is being moved. */
interface Sort {
  item: HTMLElement
  from: number
  to: number
  items: HTMLElement[]
  rects: DOMRect[]
  /** The transform each item was last given, so only the ones that change are written. */
  shifts: string[]
  /** Items run right to left, or bottom to top. */
  reversed: boolean
  keyboard: boolean
  position: string
  target: Sortable | null
  targetIndex: number
  /** Rects of the containers this item can also go to, by sortable. */
  containers: Map<Sortable, DOMRect>
  listeners: AbortController
}

export class Sortable {
  readonly container: HTMLElement
  private options: ResolvedOptions
  /** Filled on first touch: a list of thousands should not pay for drags that never happen. */
  private draggables = new Map<HTMLElement, Draggable>()
  private known = new Set<HTMLElement>()
  private itemsCache: HTMLElement[] | null = null
  private sort: Sort | null = null
  private placeholder: HTMLElement | null = null
  private settling: (() => void) | null = null
  private _enabled = true
  private bound = new AbortController()
  private observer: MutationObserver | null = null
  private scroller: Modifier | null = null

  get enabled(): boolean {
    return this._enabled
  }
  set enabled(value: boolean) {
    this._enabled = value
    for (const d of this.draggables.values()) d.enabled = value
    if (!value) this.cancel()
  }

  get interacting(): boolean {
    return this.sort !== null
  }

  constructor(container: HTMLElement, options: SortableOptions = {}) {
    this.container = container
    this.options = {
      ...options,
      axis: options.axis ?? 'y',
      animationDuration: options.animationDuration ?? 200,
      dragClass: options.dragClass ?? 'sortable-dragging',
      hoverClass: options.hoverClass ?? 'sortable-hover',
      dragZIndex: options.dragZIndex ?? '9999',
      aria: options.aria ?? true,
    }
    this.joinGroup(this.options.group)
    if (this.options.aria) setSortableContainerAttrs(container)
    this.refresh()

    const { signal } = this.bound
    // Capture runs before the item sees the event, in time to give it its Draggable.
    container.addEventListener('pointerdown', this.prepare, { signal, capture: true })
    container.addEventListener('keydown', this.onKeyDown, { signal })
    container.addEventListener(
      'focusout',
      () => {
        if (this.sort?.keyboard) this.finish(false)
      },
      { signal },
    )

    if (options.touchAction && options.touchAction !== 'none') {
      // The browser asks who may block a scroll before the first pointer event,
      // so this cannot wait for the item's Draggable.
      container.addEventListener(
        'touchmove',
        (e) => {
          if (this.sort && !this.sort.keyboard && e.cancelable) e.preventDefault()
        },
        { signal, passive: false },
      )
    }

    // Frameworks add and remove items without telling us.
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => {
        if (!this.sort) this.refresh()
      })
      this.observe()
    }
    if (options.signal?.aborted) this.destroy()
    else options.signal?.addEventListener('abort', () => this.destroy(), { once: true })
  }

  private observe(): void {
    this.observer?.observe(this.container, { childList: true, subtree: !!this.options.items })
  }

  private joinGroup(group: string | undefined): void {
    if (!group) return
    let members = groups.get(group)
    if (!members) groups.set(group, (members = new Set()))
    members.add(this)
  }

  private leaveGroup(group: string | undefined): void {
    const members = group ? groups.get(group) : undefined
    members?.delete(this)
    if (members?.size === 0) groups.delete(group!)
  }

  private getRect(el: HTMLElement): DOMRect {
    return this.options.rectChecker ? this.options.rectChecker(el) : el.getBoundingClientRect()
  }

  getItems(): HTMLElement[] {
    if (this.itemsCache) return this.itemsCache
    const { items } = this.options
    const found = items ? this.container.querySelectorAll<HTMLElement>(items) : this.container.children
    const list = (Array.from(found) as HTMLElement[]).filter((el) => !el.classList.contains(PLACEHOLDER))
    this.itemsCache = list
    return list
  }

  /** Current item elements, in order. */
  getOrder(): HTMLElement[] {
    return this.getItems().slice()
  }

  /** Re-scan the items. Changes to the container's children are picked up without it. */
  refresh(): void {
    this.itemsCache = null
    const items = this.getItems()
    const current = new Set(items)
    for (const el of this.known) {
      if (current.has(el)) continue
      this.known.delete(el)
      this.releaseItem(el)
    }
    const { aria, touchAction = 'none' } = this.options
    for (let i = 0; i < items.length; i++) {
      const el = items[i]
      if (!this.known.has(el)) {
        this.known.add(el)
        el.style.touchAction = touchAction
        el.style.userSelect = 'none'
        el.style.webkitUserSelect = 'none'
        if (!this.options.handle) el.style.cursor = 'grab'
      }
      if (aria) setSortableItemAttrs(el, i, items.length)
    }
  }

  private releaseItem(el: HTMLElement): void {
    this.draggables.get(el)?.destroy()
    this.draggables.delete(el)
    el.style.touchAction = ''
    el.style.userSelect = ''
    el.style.webkitUserSelect = ''
    el.style.cursor = ''
    if (this.options.aria) clearSortableItemAttrs(el)
  }

  /** The item an event happened in. Items can be nested deeper than the container's children. */
  private itemOf(target: EventTarget | null): HTMLElement | null {
    let el = target as HTMLElement | null
    while (el && el !== this.container) {
      if (this.known.has(el)) return el
      el = el.parentElement
    }
    return null
  }

  private prepare = (e: PointerEvent): void => {
    const item = this.itemOf(e.target)
    if (!item) return
    this.settling?.()
    if (this.draggables.has(item)) return
    const { axis, group, handle, rectChecker, holdDelay, touchAction } = this.options
    const scroll = this.options.autoScroll ?? true
    this.scroller ??= scroll ? autoScroll(scroll === true ? undefined : scroll) : null
    const draggable = new Draggable(item, {
      aria: false,
      keyboard: false,
      axis: group || axis === 'xy' ? undefined : axis,
      handle,
      rectChecker,
      holdDelay,
      touchAction,
      styleCursor: !handle,
      modifiers: this.scroller ? [this.scroller] : undefined,
      onDragStart: () => this.begin(item, false),
      onDragMove: (event) => this.follow(event),
      onDragEnd: (event) => this.finish(event.cancelled),
    })
    draggable.enabled = this._enabled
    this.draggables.set(item, draggable)
  }

  private begin(item: HTMLElement, keyboard: boolean): void {
    const items = this.getItems().slice()
    const from = items.indexOf(item)
    const rects = items.map((el) => this.getRect(el))
    const first = rects[0]
    const last = rects[rects.length - 1]
    const { axis, group, aria, dragClass, dragZIndex } = this.options
    const listeners = new AbortController()
    this.sort = {
      item,
      from,
      to: from,
      items,
      rects,
      shifts: items.map(() => ''),
      reversed: axis === 'x' ? last.left < first.left : axis === 'y' && last.top < first.top,
      keyboard,
      position: item.style.position,
      target: null,
      targetIndex: -1,
      containers: new Map(),
      listeners,
    }

    if (dragClass) item.classList.add(dragClass)
    if (dragZIndex) {
      item.style.zIndex = dragZIndex
      if (getComputedStyle(item).position === 'static') item.style.position = 'relative'
    }

    if (group) {
      const measure = () => {
        for (const member of siblings(this, group)) {
          this.sort?.containers.set(member, member.getRect(member.container))
        }
      }
      measure()
      const { signal } = listeners
      window.addEventListener('scroll', measure, { passive: true, capture: true, signal })
      window.addEventListener('resize', measure, { passive: true, signal })
    }

    if (aria) {
      setDraggingAttrs(item, true)
      announce(getMessages().pickedUp(this.labelOf(item, from), from + 1, items.length))
    }
  }

  private labelOf(item: HTMLElement, index: number): string {
    return item.getAttribute('aria-label') || item.textContent?.trim() || `Item ${index + 1}`
  }

  private follow(e: DragEvent): void {
    const s = this.sort
    if (!s) return
    const rect = s.rects[s.from]
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2

    if (this.options.group) {
      const target = this.containerAt(cx + e.totalX, cy + e.totalY)
      if (target) {
        this.setTarget(target, this.slotIn(target, cx + e.totalX, cy + e.totalY))
        this.setIndex(s.from)
        return
      }
      this.clearTarget()
    }

    // Item rects were read at the start, so compare in content space, where scrolling is no movement.
    const moved = this.draggables.get(s.item)!.getDisplacement()
    this.setIndex(this.indexAt(cx + moved.x, cy + moved.y))
  }

  private indexAt(cx: number, cy: number): number {
    const { rects, from, reversed } = this.sort!
    const { axis } = this.options
    if (axis === 'xy') {
      let best = from
      let nearest = Infinity
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i]
        const distance = (cx - r.left - r.width / 2) ** 2 + (cy - r.top - r.height / 2) ** 2
        if (distance < nearest) {
          nearest = distance
          best = i
        }
      }
      return best
    }
    let index = 0
    for (let i = 0; i < rects.length; i++) {
      if (i === from) continue
      const r = rects[i]
      const past = axis === 'y' ? cy - r.top - r.height / 2 : cx - r.left - r.width / 2
      if (reversed ? past < 0 : past > 0) index++
    }
    return index
  }

  private setIndex(index: number): void {
    const s = this.sort!
    const to = Math.max(0, Math.min(index, s.items.length - 1))
    if (to === s.to) return
    s.to = to
    this.shiftItems()
    const { onSort, id, aria } = this.options
    if (onSort) {
      onSort({
        item: s.item,
        oldIndex: s.from,
        newIndex: to,
        items: s.items,
        oldId: id?.(s.item),
        newId: id?.(s.items[to]),
        order: id && s.items.map(id),
      })
    }
    if (aria) announce(getMessages().movedTo(to + 1, s.items.length))
  }

  /** Where item `i` has to move to make room, as an offset from its own place. */
  private offsetOf(i: number): { x: number; y: number } {
    const { from, to, rects, reversed } = this.sort!
    const step = i > from && i <= to ? 1 : i < from && i >= to ? -1 : 0
    if (step === 0) return { x: 0, y: 0 }
    const r = rects
    if (this.options.axis === 'xy') {
      const slot = r[i - step]
      return {
        x: slot.left + slot.width / 2 - r[i].left - r[i].width / 2,
        y: slot.top + slot.height / 2 - r[i].top - r[i].height / 2,
      }
    }
    // Close the gap the dragged item left. Its size decides, not the neighbour's,
    // which is what keeps lists with items of different sizes steady.
    const next = r[from + step]
    const near = step > 0 !== reversed
    if (this.options.axis === 'y') {
      return { x: 0, y: near ? r[from].top - next.top : r[from].bottom - next.bottom }
    }
    return { x: near ? r[from].left - next.left : r[from].right - next.right, y: 0 }
  }

  /** Where the dragged item itself will land, as an offset from where it started. */
  private landing(): { x: number; y: number } {
    const { from, to, rects, reversed } = this.sort!
    if (from === to) return { x: 0, y: 0 }
    const a = rects[from]
    const b = rects[to]
    if (this.options.axis === 'xy') {
      return { x: b.left + (b.width - a.width) / 2 - a.left, y: b.top + (b.height - a.height) / 2 - a.top }
    }
    const far = to > from !== reversed
    return this.options.axis === 'y'
      ? { x: 0, y: far ? b.bottom - a.bottom : b.top - a.top }
      : { x: far ? b.right - a.right : b.left - a.left, y: 0 }
  }

  private shiftItems(): void {
    const s = this.sort!
    const { axis } = this.options
    const duration = prefersReducedMotion() ? 0 : this.options.animationDuration
    const transition = duration > 0 ? `transform ${duration}ms ${EASE}` : ''
    for (let i = 0; i < s.items.length; i++) {
      if (i === s.from) continue
      const { x, y } = this.offsetOf(i)
      const shift =
        axis === 'y' ? `translateY(${y}px)` : axis === 'x' ? `translateX(${x}px)` : `translate(${x}px, ${y}px)`
      if (s.shifts[i] === shift || (s.shifts[i] === '' && x === 0 && y === 0)) continue
      s.shifts[i] = shift
      s.items[i].style.transition = transition
      s.items[i].style.transform = shift
    }
    if (s.keyboard) {
      const { x, y } = this.landing()
      s.item.style.transition = transition
      s.item.style.transform = `translate(${x}px, ${y}px)`
      s.item.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }

  private containerAt(cx: number, cy: number): Sortable | null {
    for (const [member, r] of this.sort!.containers) {
      if (member._enabled && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return member
    }
    return null
  }

  private slotIn(target: Sortable, cx: number, cy: number): number {
    const items = target.getItems()
    const { axis } = target.options
    if (items.length === 0) return 0
    if (axis !== 'xy') {
      const rtl = axis === 'x' && getComputedStyle(target.container).direction === 'rtl'
      const index = items.findIndex((el) => {
        const r = target.getRect(el)
        if (axis === 'y') return cy < r.top + r.height / 2
        const mid = r.left + r.width / 2
        return rtl ? cx > mid : cx < mid
      })
      return index < 0 ? items.length : index
    }
    let best = items.length
    let nearest = Infinity
    items.forEach((el, i) => {
      const r = target.getRect(el)
      const dx = cx - r.left - r.width / 2
      const distance = dx ** 2 + (cy - r.top - r.height / 2) ** 2
      if (distance < nearest) {
        nearest = distance
        best = dx > 0 ? i + 1 : i
      }
    })
    return best
  }

  private setTarget(target: Sortable, index: number): void {
    const s = this.sort!
    if (s.target === target && s.targetIndex === index) return
    if (s.target !== target) {
      s.target?.container.classList.remove(this.options.hoverClass)
      if (this.options.hoverClass) target.container.classList.add(this.options.hoverClass)
    }
    s.target = target
    s.targetIndex = index
    this.showPlaceholder(target, index)
    if (this.options.aria) announce(getMessages().movedTo(index + 1, target.getItems().length + 1))
  }

  private clearTarget(): void {
    const s = this.sort
    if (!s?.target) return
    if (this.options.hoverClass) s.target.container.classList.remove(this.options.hoverClass)
    s.target = null
    s.targetIndex = -1
    this.placeholder?.remove()
  }

  private showPlaceholder(target: Sortable, index: number): void {
    if (!this.placeholder) {
      const { width, height } = this.sort!.rects[this.sort!.from]
      const el = document.createElement('div')
      el.className = PLACEHOLDER
      el.setAttribute('aria-hidden', 'true')
      el.style.cssText = `width:${width}px;height:${height}px;max-width:100%;box-sizing:border-box;border:2px dashed currentColor;border-radius:6px;opacity:0.3`
      this.placeholder = el
    }
    const items = target.getItems()
    if (index < items.length) items[index].before(this.placeholder)
    else target.container.append(this.placeholder)
  }

  private finish(cancelled: boolean): void {
    const s = this.sort
    if (!s) return
    this.sort = null
    s.listeners.abort()
    const { item, from, to, target } = s
    const { aria, dragClass, hoverClass, updateDOM = true, id } = this.options
    const crossing = !cancelled && target !== null
    const before = this.options.rectChecker ? null : item.getBoundingClientRect()
    const hadFocus = item.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null

    this.placeholder?.remove()
    this.placeholder = null
    if (target && hoverClass) target.container.classList.remove(hoverClass)
    if (dragClass) item.classList.remove(dragClass)
    if (aria) setDraggingAttrs(item, false)
    for (const el of s.items) {
      el.style.transition = ''
      el.style.transform = ''
    }

    const order = s.items.slice()
    order.splice(from, 1)
    let landed = from
    let announced = order.length + 1
    if (crossing) {
      const items = target.getItems().slice()
      landed = Math.min(s.targetIndex, items.length)
      if (updateDOM) place(item, items[landed] ?? null, target.container)
      items.splice(landed, 0, item)
      announced = items.length
      this.itemsCache = target.itemsCache = null
      if (updateDOM) {
        this.refresh()
        target.refresh()
      }
      const itemId = id?.(item) ?? target.options.id?.(item)
      const transfer = { item, from: this, to: target, oldIndex: from, newIndex: landed, itemId }
      this.options.onRemove?.(transfer)
      target.options.onAdd?.(transfer)
      const targetId = target.options.id
      target.options.onSortEnd?.({
        item,
        oldIndex: -1,
        newIndex: landed,
        items,
        oldId: undefined,
        newId: targetId?.(item),
        order: targetId && items.map(targetId),
      })
    } else {
      if (!cancelled) landed = to
      if (landed !== from && updateDOM) this.reorder(s.items, from, landed)
      order.splice(landed, 0, item)
      if (cancelled) this.options.onSortCancel?.(item)
      else this.emitEnd(item, from, landed, order)
    }

    if (aria) {
      const messages = getMessages()
      const label = this.labelOf(item, from)
      announce(cancelled ? messages.dragCancelled : messages.dropped(label, landed + 1, announced))
    }
    if (hadFocus?.isConnected && document.activeElement !== hadFocus) hadFocus.focus({ preventScroll: true })
    this.settle(item, before, s.position, updateDOM || cancelled)
  }

  private emitEnd(item: HTMLElement, oldIndex: number, newIndex: number, items: HTMLElement[]): void {
    const { id, onSortEnd } = this.options
    onSortEnd?.({
      item,
      oldIndex,
      newIndex,
      items,
      oldId: id?.(item),
      newId: id?.(items[newIndex]),
      order: id && items.map(id),
    })
  }

  /** Glide the item from where it was let go into its new place. */
  private settle(item: HTMLElement, before: DOMRect | null, position: string, placed: boolean): void {
    const reset = () => {
      item.style.zIndex = ''
      item.style.position = position
    }
    const duration = prefersReducedMotion() ? 0 : this.options.animationDuration
    if (!before || !item.animate || duration === 0) {
      reset()
      return
    }
    let animation: Animation | null = null
    let done = false
    const end = () => {
      if (done) return
      done = true
      this.settling = null
      animation?.cancel()
      reset()
    }
    const play = () => {
      if (done) return
      const after = item.getBoundingClientRect()
      const x = before.left - after.left
      const y = before.top - after.top
      if (!item.isConnected || (Math.abs(x) < 1 && Math.abs(y) < 1)) {
        end()
        return
      }
      animation = item.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration,
        easing: EASE,
      })
      animation.onfinish = end
    }
    this.settling = end
    if (placed) play()
    // The framework renders the new order in a microtask, before the next frame.
    else requestAnimationFrame(play)
  }

  private reorder(items: HTMLElement[], from: number, to: number): void {
    const next = from < to ? items[to].nextSibling : items[to]
    place(items[from], next, items[to].parentElement ?? this.container)
    this.refresh()
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const { keyboard = this.options.aria, handle, axis } = this.options
    if (!keyboard || !this._enabled || e.altKey || e.ctrlKey || e.metaKey) return
    const s = this.sort
    const target = e.target as HTMLElement
    const toggles = e.key === ' ' || e.key === 'Enter'

    if (!s) {
      const item = this.itemOf(target)
      if (!toggles || !item) return
      const grip = handle ? target === item || target.matches(handle) : target === item
      if (!grip || (!handle && target.matches(NATIVE_CONTROLS))) return
      e.preventDefault()
      e.stopPropagation()
      this.settling?.()
      this.begin(item, true)
      return
    }
    if (!s.keyboard) return

    if (toggles || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      this.finish(!toggles)
      return
    }
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!dx && !dy) return
    e.preventDefault()
    e.stopPropagation()

    const along = axis === 'y' ? dy : axis === 'x' ? dx : dx || dy
    const across = axis === 'y' ? dx : axis === 'x' ? dy : 0
    if (across && this.options.group) {
      this.hop(across)
    } else if (s.target) {
      const size = s.target.getItems().length
      this.setTarget(s.target, Math.max(0, Math.min(s.targetIndex + along, size)))
    } else if (axis === 'xy' && dy) {
      this.setIndex(this.rowNeighbour(dy))
    } else {
      this.setIndex(s.to + (s.reversed ? -along : along))
    }
  }

  /** The item above or below the current slot in a grid. */
  private rowNeighbour(dy: number): number {
    const { rects, to } = this.sort!
    const here = rects[to]
    const x = here.left + here.width / 2
    let best = to
    let nearest = Infinity
    rects.forEach((r, i) => {
      const down = (r.top - here.top) * dy
      if (down < here.height / 2) return
      const distance = down * 1000 + Math.abs(r.left + r.width / 2 - x)
      if (distance < nearest) {
        nearest = distance
        best = i
      }
    })
    return best
  }

  /** Take the item to the next container in a direction, for keyboard users. */
  private hop(direction: number): void {
    const s = this.sort!
    const side = this.options.axis === 'x' ? 'top' : 'left'
    const all: Array<[Sortable, DOMRect]> = [[this, this.getRect(this.container)], ...s.containers]
    const row = all.filter(([m]) => m === this || m._enabled).sort((a, b) => a[1][side] - b[1][side])
    const at = row.findIndex(([m]) => m === (s.target ?? this))
    const next = row[at + direction]?.[0]
    if (!next) return
    if (next === this) {
      this.clearTarget()
      if (this.options.aria) announce(getMessages().movedTo(s.to + 1, s.items.length))
    } else {
      this.setTarget(next, Math.min(s.target ? s.targetIndex : s.to, next.getItems().length))
      next.container.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }
  }

  /** Stop the current drag and leave the order as it was. */
  cancel(): void {
    const s = this.sort
    if (!s) return
    if (s.keyboard) this.finish(true)
    else this.draggables.get(s.item)?.cancel(true)
  }

  /** Move an item from code. */
  move(fromIndex: number, toIndex: number): void {
    const items = this.getItems().slice()
    if (fromIndex === toIndex || !items[fromIndex] || !items[toIndex]) return
    if (this.options.updateDOM !== false) this.reorder(items, fromIndex, toIndex)
    const [item] = items.splice(fromIndex, 1)
    items.splice(toIndex, 0, item)
    this.emitEnd(item, fromIndex, toIndex, items)
  }

  /** Update options in place. Changes that affect how items are dragged apply from the next drag. */
  updateOptions(partial: Partial<SortableOptions>): void {
    const old = { ...this.options }
    for (const key in partial) {
      const value = partial[key as keyof SortableOptions]
      // Undefined means "not set" for options that have a default.
      if (value !== undefined || !(key in DEFAULTED)) Object.assign(this.options, { [key]: value })
    }
    const changed = (key: keyof SortableOptions) => old[key] !== this.options[key]
    if (changed('group')) {
      this.leaveGroup(old.group)
      this.joinGroup(this.options.group)
    }
    if (changed('items')) {
      this.observer?.disconnect()
      this.observe()
    }
    if (changed('autoScroll')) this.scroller = null
    if (REBIND.some(changed) && !this.sort) {
      for (const el of this.known) this.releaseItem(el)
      this.known.clear()
      this.refresh()
    }
  }

  destroy(): void {
    this.cancel()
    this.settling?.()
    this.bound.abort()
    this.observer?.disconnect()
    for (const el of this.known) this.releaseItem(el)
    this.known.clear()
    this.itemsCache = null
    if (this.options.aria) clearSortableContainerAttrs(this.container)
    this.leaveGroup(this.options.group)
  }
}

const DEFAULTED = { axis: 1, animationDuration: 1, dragClass: 1, hoverClass: 1, dragZIndex: 1, aria: 1 }

/** Options the items' Draggables or styles are built from. */
const REBIND = [
  'handle',
  'axis',
  'items',
  'group',
  'rectChecker',
  'holdDelay',
  'touchAction',
  'autoScroll',
  'aria',
] as const satisfies ReadonlyArray<keyof SortableOptions>

/** Insert without resetting iframes, videos and animations, where the browser can. */
function place(item: HTMLElement, next: Node | null, parent: HTMLElement): void {
  const p = parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void }
  if (p.moveBefore && item.isConnected && p.isConnected) p.moveBefore(item, next)
  else p.insertBefore(item, next)
}

export function sortable(container: HTMLElement | string, options?: SortableOptions): Sortable {
  const el = typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container

  if (!el) throw new Error(`Container not found: ${container}`)

  return new Sortable(el, options)
}

export default sortable
