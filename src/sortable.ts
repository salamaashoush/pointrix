// Sortable lists and grids, with transfers between containers that share a `group`

import { Pointrix, styleSurface } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { prefersReducedMotion } from './types'
import type { ModifierContext, Point } from './types'
import { arrow, clamp, find, inHandle, isGrip, listen, mark, safely, stop } from './dom'
import { Space, readPlacement, writePlacement } from './space'
import type { Placement } from './space'
import { autoScroll } from './modifiers/auto-scroll'
import type { AutoScrollModifier, AutoScrollOptions } from './modifiers/auto-scroll'
import {
  setSortableItemAttrs,
  clearSortableItemAttrs,
  setSortableContainerAttrs,
  clearSortableContainerAttrs,
  setDraggingAttrs,
  announce,
  getMessages,
} from './aria'

type Inherited = 'rectChecker' | 'threshold' | 'holdDelay' | 'touchAction' | 'ignoreFrom' | 'allowFrom' | 'signal'

export interface SortableOptions extends Pick<PointrixOptions, Inherited> {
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

const groups = new Map<string, Set<Sortable>>()
/** The list that styled an item last. Items can move between lists without telling us. */
const owners = new WeakMap<HTMLElement, Sortable>()

/** Everything that exists only while an item is being moved. */
interface Sort {
  item: HTMLElement
  /** Places among `items`, which leaves out hidden ones. */
  from: number
  to: number
  items: HTMLElement[]
  rects: DOMRect[]
  middles: Point[]
  /** Inline styles to give back. */
  saved: Map<HTMLElement, Partial<CSSStyleDeclaration>>
  /** The transform each item was last given, so only the ones that change are written. */
  shifts: string[]
  /** Items run right to left, or bottom to top. */
  reversed: boolean
  keyboard: boolean
  target: Sortable | null
  targetIndex: number
  /** Rects of the containers this item can go to, its own among them. */
  containers: Map<Sortable, DOMRect>
  /** Items of the grid the item is over, as they were before it came, and where that grid was. */
  slots?: { grid: Sortable; items: HTMLElement[]; middles: Point[]; x: number; y: number }
  stopWatching?: AbortController
}

const middle = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
/** Our own placeholder came or went, which changes no item. */
const onlyPlaceholder = (r: MutationRecord) =>
  [...r.addedNodes, ...r.removedNodes].every((n) => (n as Element).className === PLACEHOLDER)
const sized = (r: DOMRect) => r.width || r.height
const gapOf = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

/** One pointer engine on the container serves every item, so long lists cost no more than short ones. */
export class Sortable extends Pointrix {
  readonly container: HTMLElement
  _sort: Sort | null = null
  _list: SortableOptions
  /** Every item and the index it was last given. */
  _known = new Map<HTMLElement, number>()
  _size = 0
  _itemsCache: HTMLElement[] | null = null
  _pressed: HTMLElement | null = null
  _placeholder: HTMLElement | null = null
  _settling: (() => void) | undefined
  /** Options that wait for the end of the sort. */
  _pending: Partial<SortableOptions> | undefined
  _keys: AbortController
  _watcher: MutationObserver
  _space = new Space()
  _place: Placement = { x: 0, y: 0, rest: '' }
  _origin: Point = { x: 0, y: 0 }
  _scroller: AutoScrollModifier | null = null
  _context = {} as ModifierContext

  constructor(container: HTMLElement, options: SortableOptions = {}) {
    super(container, options, false)
    this.container = container
    this._list = { ...options }
    this.priority = 5
    this._maxPointers = 1
    this._join(options.group)
    if (options.aria !== false) setSortableContainerAttrs(container)

    this._keys = listen(container, {
      keydown: (e) => this._keyDown(e),
      // Later, because Chrome says so in the middle of removing an element.
      focusout: () => {
        const s = this._sort
        if (s?.keyboard) queueMicrotask(() => this._sort === s && this._drop(false))
      },
    })
    // Frameworks add and remove items without telling us.
    this._watcher = new MutationObserver((records) => {
      if (records.every(onlyPlaceholder)) return
      if (!this._sort) this.refresh()
      else {
        this._itemsCache = null
        if (!this.getItems().includes(this._sort.item)) this.cancel()
      }
    })
    this._observe()
    this.refresh()
  }

  get _axis(): 'x' | 'y' | 'xy' {
    return this._list.axis ?? 'y'
  }

  get _aria(): boolean {
    return this._list.aria !== false
  }

  get interacting(): boolean {
    return !!this._sort
  }

  _observe(): void {
    this._watcher.observe(this.container, { childList: true, subtree: !!this._list.items })
  }

  _join(group: string | undefined): void {
    if (group) groups.set(group, (groups.get(group) ?? new Set()).add(this))
  }

  _leave(): void {
    for (const [name, members] of groups) if (members.delete(this) && !members.size) groups.delete(name)
  }

  getItems(): HTMLElement[] {
    const { items } = this._list
    return (this._itemsCache ??= [
      ...((items ? this.container.querySelectorAll(items) : this.container.children) as Iterable<HTMLElement>),
    ].filter((el) => !el.classList.contains(PLACEHOLDER)))
  }

  /** Current item elements, in order. */
  getOrder(): HTMLElement[] {
    return [...this.getItems()]
  }

  /** Re-scan the items. Changes to the container's children are picked up without it. */
  refresh(): void {
    this._watcher.takeRecords()
    this._itemsCache = null
    const items = this.getItems()
    const { length } = items
    const resized = this._size !== length
    this._size = length
    items.forEach((el, i) => {
      const was = this._known.get(el)
      const isNew = was === undefined
      if (was !== i) this._known.set(el, i)
      if (isNew) {
        owners.set(el, this)
        styleSurface(el, this._list.touchAction)
        if (!this._list.handle) el.style.cursor = 'grab'
      }
      if (this._aria && (resized || was !== i))
        setSortableItemAttrs(
          el,
          i,
          length,
          isNew,
          isNew && this._list.keyboard !== false && isGrip(el, el, this._list.handle),
        )
    })
    if (this._known.size === length) return
    const kept = new Set(items)
    for (const el of this._known.keys()) if (!kept.has(el)) this._forget(el)
  }

  _forget(el: HTMLElement): void {
    this._known.delete(el)
    // Already set up by the list it moved to.
    if (owners.get(el) !== this) return
    owners.delete(el)
    styleSurface(el)
    el.style.cursor = ''
    if (this._aria) clearSortableItemAttrs(el)
  }

  /** The item an event happened in. Items can be nested deeper than the container's children. */
  _itemOf(target: EventTarget | null): HTMLElement | null {
    let el = target as HTMLElement | null
    while (el && !this._known.has(el)) el = el === this.container ? null : el.parentElement
    return el
  }

  _wants(e: PointerEvent): boolean {
    this._pressed = this._itemOf(e.target)
    return !!this._pressed && inHandle(e.target as Element, this._pressed, this._list.handle)
  }

  startFromEvent(e: PointerEvent): void {
    this._pressed = this._itemOf(e.target)
    if (this._pressed) super.startFromEvent(e)
  }

  _onPointer(): void {
    this._settling?.()
  }

  _onStart(): void {
    // Keys may have lifted an item already.
    this._drop(true)
    if (!this._active) return
    const item = this._pressed!
    this._lift(item, false)
    if (!this._sort) {
      this._release()
      return
    }
    // The pointer sets the pace, not a transition of the page.
    item.style.transition = 'none'
    const { x, y } = readPlacement(item, this._place)
    this._origin = { x, y }
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._list.rectChecker)
      this._space.capture(
        item,
        this._place,
        () => this._invalidate(),
        () => ({ x: this._place.x - x, y: this._place.y - y }),
      )
    item.style.willChange = 'transform'
    if (!this._list.handle) item.style.cursor = 'grabbing'
    const { autoScroll: scroll = true } = this._list
    this._scroller = scroll ? autoScroll(scroll === true ? undefined : scroll) : null
    this._context.element = item
    this._context.onScroll = () => {
      this._space.follow()
      this._flush()
    }
    this._scroller?.onStart(this._context)
  }

  _onMove(e: InteractionEvent): void {
    const s = this._sort
    if (!s) return
    const { total, current } = e.pointers[0]
    const { _place: place, _space: space } = this
    const moved = space.toLocal(total.x, total.y)
    const { group } = this._list
    const start = s.rects[s.from]
    // Item rects were read at the start, so compare in content space, where scrolling is no movement.
    const at = middle(start)
    const x = this._axis === 'y' && !group ? 0 : moved.x
    const y = this._axis === 'x' && !group ? 0 : moved.y
    place.x = this._origin.x + x
    place.y = this._origin.y + y
    writePlacement(s.item, place)
    this._context.pointer = current
    this._scroller?.modify(this._context)

    const seen = { x: at.x + total.x, y: at.y + total.y }
    let over: Sortable | undefined
    for (const [m, r] of s.containers) {
      if (!m._enabled || seen.x < r.left || seen.x > r.right || seen.y < r.top || seen.y > r.bottom) continue
      // The innermost of nested lists. Of others that overlap, not the one the item is from.
      if (!over || over.container.contains(m.container) || (over === this && !m.container.contains(this.container)))
        over = m
    }
    if (over && over !== this) {
      this._setTarget(over, over._slotAt(seen, s))
      this._setIndex(s.from)
      return
    }
    this._setTarget(null, -1)
    this._setIndex(this._indexAt({ x: at.x + x * space.scaleX, y: at.y + y * space.scaleY }))
  }

  _onEnd(e: InteractionEvent): void {
    this._space.release()
    this._scroller?.onEnd()
    this._drop(e.cancelled)
  }

  _lift(item: HTMLElement, keyboard: boolean): void {
    this._settling?.()
    const { items, rects } = this._measure()
    const index = items.indexOf(item)
    // Removed from the page a moment ago.
    if (index < 0) return
    const { group, dragClass = 'sortable-dragging', dragZIndex = '9999' } = this._list
    const first = rects[0]
    const last = rects.at(-1)!
    const s: Sort = (this._sort = {
      item,
      from: index,
      to: index,
      items,
      rects,
      middles: rects.map(middle),
      saved: new Map(),
      shifts: [],
      reversed: this._axis === 'x' ? last.left < first.left : this._axis === 'y' ? last.top < first.top : this._rtl,
      keyboard,
      target: null,
      targetIndex: -1,
      containers: new Map(),
    })

    this._save(item)
    mark(item, dragClass, true)
    if (dragZIndex) {
      item.style.zIndex = dragZIndex
      if (getComputedStyle(item).position === 'static') item.style.position = 'relative'
    }
    // Lists inside the item go along with it.
    const members = group ? [...groups.get(group)!].filter((m) => !item.contains(m.container)) : []
    if (members.length > 1) {
      const measure = () => {
        for (const m of members) s.containers.set(m, m.getRect(m.container))
      }
      measure()
      s.stopWatching = listen(window, { scroll: measure, resize: measure }, { passive: true, capture: true })
    }
    if (this._aria) {
      setDraggingAttrs(item, true)
      const all = this.getItems()
      const place = all.indexOf(item)
      announce(getMessages().pickedUp(this._labelOf(item, place), place + 1, all.length), item)
    }
  }

  /** Items that take up space, and where. */
  _measure(): { items: HTMLElement[]; rects: DOMRect[] } {
    const rects: DOMRect[] = []
    const items = this.getItems().filter((el) => {
      const r = this.getRect(el)
      return (r.width || r.height || el.checkVisibility?.() !== false) && rects.push(r)
    })
    return { items, rects }
  }

  _save(el: HTMLElement): void {
    const { transform, transition, zIndex, position } = el.style
    const { saved } = this._sort!
    if (!saved.has(el)) saved.set(el, { transform, transition, zIndex, position })
  }

  get _rtl(): boolean {
    return this._axis !== 'y' && getComputedStyle(this.container).direction === 'rtl'
  }

  _labelOf(item: HTMLElement, index: number): string {
    return item.getAttribute('aria-label') || item.textContent?.trim() || getMessages().item(index + 1)
  }

  _nearest(middles: Point[], at: Point): number {
    let best = -1
    let nearest = Infinity
    middles.forEach((m, i) => {
      const distance = gapOf(m, at)
      if (distance < nearest) {
        nearest = distance
        best = i
      }
    })
    return best
  }

  _indexAt(at: Point): number {
    const { middles, from: own, reversed } = this._sort!
    const axis = this._axis
    if (axis === 'xy') return this._nearest(middles, at)
    let index = 0
    middles.forEach((m, i) => {
      const past = at[axis] - m[axis]
      if (i !== own && (reversed ? past < 0 : past > 0)) index++
    })
    return index
  }

  /** Where an item from another container would go. */
  _slotAt(at: Point, s: Sort): number {
    const axis = this._axis
    const rtl = this._rtl
    const all = this.getItems()
    if (axis === 'xy') {
      // The placeholder reflows a grid, so finding a place among moved items could go back and forth.
      const entering = s.slots?.grid !== this
      if (entering) {
        // In the list it leaves, the placeholder may be what holds this grid in place.
        s.target?.container.querySelector(`.${PLACEHOLDER}`)?.remove()
        for (const m of s.containers.keys()) s.containers.set(m, m.getRect(m.container))
      }
      const { left, top } = s.containers.get(this)!
      const x = left - this.container.scrollLeft
      const y = top - this.container.scrollTop
      if (entering) {
        const { items, rects } = this._measure()
        s.slots = { grid: this, items, middles: rects.map(middle), x, y }
      }
      const slots = s.slots!
      const seen = { x: at.x - x + slots.x, y: at.y - y + slots.y }
      let near = this._nearest(slots.middles, seen)
      if (near >= 0 && seen.x > slots.middles[near].x !== rtl) near++
      const place = all.indexOf(slots.items[near])
      return place < 0 ? all.length : place
    }
    // Bisect, to measure a few items instead of all of them each frame.
    let from = 0
    let to = all.length
    let slot = to
    while (from < to) {
      const half = (from + to) >> 1
      let i = half
      let r = this.getRect(all[i])
      // Hidden items are nowhere, so ask the next one that shows.
      while (!sized(r) && ++i < to) r = this.getRect(all[i])
      if (i === to) to = half
      else if (rtl ? at[axis] > middle(r)[axis] : at[axis] < middle(r)[axis]) slot = to = i
      else from = i + 1
    }
    return slot
  }

  _setIndex(index: number): void {
    const s = this._sort!
    const to = clamp(index, 0, s.items.length - 1)
    const was = s.to
    if (to === was) return
    s.to = to
    this._shift(was)
    const { onSort, id } = this._list
    const { oldIndex, newIndex, items } = this._result(s)
    if (onSort) {
      const itemId = id?.(s.item)
      onSort({ item: s.item, oldIndex, newIndex, items, oldId: itemId, newId: itemId, order: id && items.map(id) })
    }
    if (this._aria) announce(getMessages().movedTo(newIndex + 1, items.length), s.item)
  }

  /** The new order. Items may have come and gone since the start, and hidden ones count too. */
  _result({ item, items: seen, from, to }: Sort): { oldIndex: number; newIndex: number; items: HTMLElement[] } {
    const items = this.getOrder()
    const oldIndex = items.indexOf(item)
    let at = to
    while (at !== from && !items.includes(seen[at])) at += from < to ? -1 : 1
    if (at === from) return { oldIndex, newIndex: oldIndex, items }
    items.splice(oldIndex, 1)
    const newIndex = items.indexOf(seen[at]) + (from < to ? 1 : 0)
    items.splice(newIndex, 0, item)
    return { oldIndex, newIndex, items }
  }

  /** Make room at the new place. Only items between it and the last one have to move. */
  _shift(was: number): void {
    const s = this._sort!
    const { rects, middles, items, item, from: a, to: b, keyboard, reversed, shifts } = s
    const axis = this._axis
    const duration = this._duration()
    const step = b > a ? 1 : -1
    const start = axis === 'y' ? 'top' : 'left'
    const end = axis === 'y' ? 'bottom' : 'right'
    const [near, far] = step > 0 !== reversed ? ([start, end] as const) : ([end, start] as const)
    // Close the gap the dragged item left. Its size decides, not the neighbour's,
    // which is what keeps lists with items of different sizes steady.
    const gap = a === b ? 0 : rects[a][near] - rects[a + step][near]
    const move = (i: number, x: number, y: number) => {
      const shift =
        axis === 'y' ? `translateY(${y}px)` : axis === 'x' ? `translateX(${x}px)` : `translate(${x}px, ${y}px)`
      if (shifts[i] === shift) return
      shifts[i] = shift
      const el = items[i]
      this._save(el)
      const { transform } = s.saved.get(el)!
      el.style.transition = duration ? `transform ${duration}ms ${EASE}` : 'none'
      el.style.transform = transform ? `${shift} ${transform}` : shift
    }
    const moveTo = (i: number, slot: number) => {
      if (slot === i) move(i, 0, 0)
      else if (axis === 'xy') move(i, middles[slot].x - middles[i].x, middles[slot].y - middles[i].y)
      else {
        const by = i === a ? rects[b][far] - rects[a][far] : gap
        move(i, by, by)
      }
    }
    for (let i = Math.min(was, b); i <= Math.max(was, b); i++) {
      if (i !== a) moveTo(i, step > 0 ? (i > a && i <= b ? i - 1 : i) : i >= b && i < a ? i + 1 : i)
    }
    if (!keyboard) return
    moveTo(a, b)
    item.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  _duration(): number {
    return prefersReducedMotion() ? 0 : (this._list.animationDuration ?? 200)
  }

  _setTarget(target: Sortable | null, index: number): void {
    const s = this._sort!
    if (s.target === target && s.targetIndex === index) return
    const { hoverClass = 'sortable-hover' } = this._list
    if (s.target !== target) {
      mark(s.target?.container, hoverClass, false)
      mark(target?.container, hoverClass, true)
    }
    if (s.target !== target && target !== s.slots?.grid) s.slots = undefined
    s.target = target
    s.targetIndex = index
    if (!target) {
      this._placeholder?.remove()
      return
    }
    if (!this._placeholder) {
      const { width, height } = s.rects[s.from]
      this._placeholder = document.createElement('div')
      this._placeholder.className = PLACEHOLDER
      this._placeholder.ariaHidden = 'true'
      this._placeholder.style.cssText = `width:${width}px;height:${height}px;max-width:100%;box-sizing:border-box;border:2px dashed currentColor;border-radius:6px;opacity:0.3`
    }
    const items = target.getItems()
    target._insert(this._placeholder, index)
    if (this._aria) announce(getMessages().movedTo(index + 1, items.length + 1), s.item)
  }

  _drop(cancelled: boolean): void {
    const s = this._sort
    if (!s) return
    const { item, targetIndex } = s
    this._itemsCache = null
    const { oldIndex, newIndex: ownIndex, items: own } = this._result(s)
    if (oldIndex < 0) cancelled = true
    const target = !cancelled && s.target?._enabled ? s.target : null
    const { dragClass = 'sortable-dragging', handle } = this._list
    const label = this._labelOf(item, s.from)
    const before = this._list.rectChecker ? null : item.getBoundingClientRect()
    const focused = document.activeElement as HTMLElement | null

    this._setTarget(null, -1)
    this._sort = this._placeholder = null
    s.stopWatching?.abort()
    mark(item, dragClass, false)
    if (this._aria) setDraggingAttrs(item, false)
    item.style.willChange = ''
    if (!handle) item.style.cursor = 'grab'
    const { saved } = s
    for (const [el, { transform = '' }] of saved) {
      el.style.transition = 'none'
      el.style.transform = transform
    }
    const pending = this._pending
    this._pending = undefined
    if (pending) this.updateOptions(pending)
    const { updateDOM = true, id, onRemove, onSortCancel } = this._list

    const list = target ? target.getOrder() : cancelled ? this.getOrder() : own
    const newIndex = target ? Math.min(targetIndex, list.length) : cancelled ? oldIndex : ownIndex
    if (target) {
      if (updateDOM) target._insert(item, newIndex)
      list.splice(newIndex, 0, item)
    } else if (updateDOM && newIndex !== oldIndex) {
      // Beside the item it passed last, which decides between two wrappers.
      const down = newIndex > oldIndex
      const beside = list[newIndex + (down ? -1 : 1)]
      insert(item, down ? beside.nextSibling : beside, beside.parentElement!)
    }
    this.refresh()
    target?.refresh()
    // Settle the styles above before the page's own transitions are back.
    void getComputedStyle(item).transform
    for (const [el, { transition = '' }] of saved) el.style.transition = transition

    if (cancelled) safely(() => onSortCancel?.(item))
    else if (target) {
      const itemId = id?.(item) ?? target._list.id?.(item)
      const transfer = { item, from: this as Sortable, to: target, oldIndex, newIndex, itemId }
      safely(() => onRemove?.(transfer))
      safely(() => target._list.onAdd?.(transfer))
      safely(() => target._emitEnd(item, -1, newIndex, list))
    } else safely(() => this._emitEnd(item, oldIndex, newIndex, list))

    if (this._aria) {
      const { dragCancelled, dropped } = getMessages()
      announce(cancelled ? dragCancelled : dropped(label, newIndex + 1, list.length), item)
    }
    if (focused && item.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true })
    const { zIndex = '', position = '' } = saved.get(item)!
    const host = target ?? this
    host._settle(item, before, { zIndex, position }, updateDOM || cancelled)
    if (host._destroyed) host._settling?.()
  }

  _emitEnd(item: HTMLElement, oldIndex: number, newIndex: number, items: HTMLElement[]): void {
    const { id, onSortEnd } = this._list
    onSortEnd?.({
      item,
      oldIndex,
      newIndex,
      items,
      oldId: oldIndex < 0 ? undefined : id?.(item),
      newId: id?.(item),
      order: id && items.map(id),
    })
  }

  /** Glide the item from where it was let go into its new place. */
  _settle(item: HTMLElement, before: DOMRect | null, styles: Partial<CSSStyleDeclaration>, placed: boolean): void {
    this._settling?.()
    const duration = this._duration()
    let animation: Animation | undefined
    const end = (this._settling = () => {
      if (this._settling !== end) return
      this._settling = undefined
      animation?.cancel()
      Object.assign(item.style, styles)
    })
    const play = () => {
      if (this._settling !== end) return
      const after = before && item.getBoundingClientRect()
      const x = after ? before.left - after.left : 0
      const y = after ? before.top - after.top : 0
      if (!duration || !item.animate || !item.isConnected || Math.abs(x) + Math.abs(y) < 1) {
        end()
        return
      }
      const { transform } = getComputedStyle(item)
      const rest = transform === 'none' ? '' : ` ${transform}`
      animation = item.animate([{ transform: `translate(${x}px, ${y}px)${rest}` }, {}], { duration, easing: EASE })
      animation.onfinish = end
    }
    if (placed) play()
    // The framework renders the new order in a microtask, before the next frame.
    else requestAnimationFrame(play)
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._aria, handle, group } = this._list
    if (!keyboard || !this._enabled || e.altKey || e.ctrlKey || e.metaKey) return
    const s = this._sort
    const toggles = e.key === ' ' || e.key === 'Enter'
    if (!s) {
      const item = this._itemOf(e.target)
      if (toggles && item && isGrip(e.target as Element, item, handle)) {
        stop(e)
        if (!e.repeat) this._lift(item, true)
      }
      return
    }
    const direction = arrow(e.key)
    if (!s.keyboard || !(toggles || direction || e.key === 'Escape')) return
    stop(e)
    if (!direction) {
      if (!e.repeat) this._drop(!toggles)
      return
    }

    const axis = this._axis
    const [dx, dy] = direction
    const along = axis === 'y' ? dy : axis === 'x' ? dx : dx || dy
    if (!along && group) this._hop(dx || dy)
    else if (s.target)
      this._setTarget(
        s.target,
        clamp(s.targetIndex + (dx && s.target._rtl ? -along : along), 0, s.target.getItems().length),
      )
    else if (axis === 'xy' && dy) {
      // The nearest item of the next row.
      const here = s.middles[s.to]
      const beyond = (m: Point, i: number) => (m.y - here.y) * dy > s.rects[i].height / 2
      const rows = s.middles.map((m, i) => (beyond(m, i) ? m : { x: Infinity, y: 0 }))
      const next = this._nearest(rows, here)
      if (next >= 0) this._setIndex(next)
    } else this._setIndex(s.to + (s.reversed ? -along : along))
  }

  /** Take the item to the next container in a direction, for keyboard users. */
  _hop(direction: number): void {
    const s = this._sort!
    const side = this._axis === 'x' ? 'top' : 'left'
    // Without a size it is in a closed tab or not in the page, and the item would vanish into it.
    const flat = ![...s.containers.values()].some(sized)
    const row = [...s.containers]
      .filter(([m, r]) => m === this || (m._enabled && (flat || sized(r))))
      .sort((a, b) => a[1][side] - b[1][side])
    const next = row[row.findIndex(([m]) => m === (s.target ?? this)) + direction]?.[0]
    if (!next) return
    if (next === this) this._setTarget(null, -1)
    else this._setTarget(next, Math.min(s.target ? s.targetIndex : s.to, next.getItems().length))
    next.container.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  /** Stop the current sort and leave the order as it was. */
  cancel(): void {
    super.cancel(true)
    this._drop(true)
  }

  /** Move an item from code. */
  move(fromIndex: number, toIndex: number): void {
    const items = this.getOrder()
    const [item, to] = [items[fromIndex], items[toIndex]]
    if (!item || !to || item === to) return
    if (this._list.updateDOM !== false) {
      insert(item, fromIndex < toIndex ? to.nextSibling : to, to.parentElement!)
      this.refresh()
    }
    items.splice(fromIndex, 1)
    items.splice(toIndex, 0, item)
    this._emitEnd(item, fromIndex, toIndex, items)
  }

  /** Put an element at an index. Items may sit in wrappers of their own. */
  _insert(el: HTMLElement, index: number): void {
    const items = this.getItems()
    const next = items[index]
    const last = items.at(-1)
    insert(el, next ?? last?.nextSibling ?? null, (next ?? last)?.parentElement ?? this.container)
  }

  /** Update options in place. During a sort, callbacks change at once and the rest waits for its end. */
  updateOptions(partial: Partial<SortableOptions>): void {
    if (this._sort) {
      const all = Object.entries(partial)
      const now = ([name]: [string, unknown]) => /^(on|id$)/.test(name)
      this._pending = { ...this._pending, ...Object.fromEntries(all.filter((o) => !now(o))) }
      partial = Object.fromEntries(all.filter(now))
    }
    // Undo with the old options what refresh does again with the new ones.
    const rebuild = ['handle', 'items', 'touchAction', 'aria'].some((k) => k in partial)
    if (rebuild) for (const el of this._known.keys()) this._forget(el)
    super.updateOptions(partial)
    Object.assign(this._list, partial)
    if ('group' in partial) {
      this._leave()
      this._join(partial.group)
    }
    if ('aria' in partial) (this._aria ? setSortableContainerAttrs : clearSortableContainerAttrs)(this.container)
    if (rebuild) {
      this._watcher.disconnect()
      this._observe()
      this.refresh()
    }
  }

  destroy(): void {
    this.cancel()
    this._enabled = false
    super.destroy()
    this._settling?.()
    this._keys.abort()
    this._watcher.disconnect()
    for (const el of this._known.keys()) this._forget(el)
    this._itemsCache = null
    if (this._aria) clearSortableContainerAttrs(this.container)
    this._leave()
  }
}

/** Insert without resetting iframes, videos and animations, where the browser can. */
function insert(item: HTMLElement, next: Node | null, parent: Element): void {
  const p = parent as Element & { moveBefore?: (node: Node, child: Node | null) => void }
  if (p.moveBefore && item.isConnected && p.isConnected) p.moveBefore(item, next)
  else p.insertBefore(item, next)
}

/** Make the items of a container sortable, given itself or by selector. */
export function sortable(container: HTMLElement | string, options?: SortableOptions): Sortable {
  return new Sortable(find(container), options)
}

export default sortable
