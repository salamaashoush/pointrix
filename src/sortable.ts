// Sortable lists and grids, with transfers between containers that share a `group`

import { Pointrix, notify, styleSurface } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { applyModifiers, prefersReducedMotion, runModifiers } from './types'
import type { Modifier, ModifierContext, Point } from './types'
import { clamp, find, inHandle, isGrip, keyAction, listen, mark, safely, stop } from './dom'
import type { Keys } from './dom'
import { drops } from './drops'
import { OVERLAY } from './overlay-class'
import type { Overlay, Preview } from './overlay'
import { visibleBox } from './visible'
import type { Box } from './visible'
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
  copyOf,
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
  /** CSS easing of those animations */
  easing?: string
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
  /** Whether an item of another list, or a `Draggable`, may come in. Default: everything of the group. */
  accept?: (item: HTMLElement, from: Sortable | null, data?: unknown) => boolean
  /** Trade places with the item it is dropped on, instead of moving the others up. Only within the list. */
  swap?: boolean
  /** Run on the item while a pointer drags it, such as `restrict({ bounds: 'parent' })`. */
  modifiers?: Modifier[]
  /** Items can also be dropped on drop zones (default false). The order then stays as it was. */
  droppable?: boolean
  /** What drop zones should know about an item. */
  data?: (item: HTMLElement) => unknown
  /**
   * Drag a copy in the top layer, where nothing clips it, while the item shows
   * where it would go. Pass `overlay()` from `pointrix/overlay`.
   */
  overlay?: Overlay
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
   * move, Escape cancels. On by default unless `aria` is false. `keys`
   * replaces the keys, as in `{ j: 'down', k: 'up', x: 'toggle' }`.
   */
  keyboard?: boolean | { keys?: Keys }
  /** Called when an item is picked up */
  onSortStart?: (event: SortStartEvent) => void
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

export interface SortStartEvent {
  item: HTMLElement
  index: number
  items: HTMLElement[]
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
  /** The item, or the copy that was made of a `Draggable`. */
  item: HTMLElement
  /** Null when it was a `Draggable`. */
  from: Sortable | null
  to: Sortable
  oldIndex: number
  newIndex: number
  /** id of the transferred item — only present when `id` option is set. */
  itemId?: string
  /** The `Draggable` that was dropped, and its `data`. */
  source?: HTMLElement
  data?: unknown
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
  /** The visible part of the containers this item can go to, its own among them. */
  containers: Map<Sortable, Box>
  /** Items of the grid the item is over, as they were before it came, and where that grid was. */
  slots?: { grid: Sortable; items: HTMLElement[]; middles: Point[]; x: number; y: number }
  stopWatching?: AbortController
}

/** What finding a place in a list needs to know, whether the item is from a list or not. */
type Visit = Pick<Sort, 'target' | 'containers' | 'slots'>

const middle = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
/** Something that is in the list only during a drag. */
const isOurs = ({ classList: c }: Element) => !!c && (c.contains(PLACEHOLDER) || c.contains(OVERLAY))
/** Our own placeholder came or went, which changes no item. */
const onlyPlaceholder = (r: MutationRecord) => [...r.addedNodes, ...r.removedNodes].every((n) => isOurs(n as Element))
const sized = (r: Box) => r.width || r.height
const gapOf = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

/** The innermost of the lists at a point. Of others that overlap, not the one the item is from. */
function listAt({ containers }: Visit, at: Point, own?: Sortable): Sortable | undefined {
  let over: Sortable | undefined
  for (const [m, r] of containers) {
    if (!m._enabled || at.x < r.left || at.x > r.right || at.y < r.top || at.y > r.bottom || !sized(r)) continue
    if (!over || over.container.contains(m.container) || (over === own && !m.container.contains(own.container)))
      over = m
  }
  return over
}

function placeholderOf({ width, height }: { width: number; height: number }): HTMLElement {
  const el = document.createElement('div')
  el.className = PLACEHOLDER
  el.ariaHidden = 'true'
  el.style.cssText = `width:${width}px;height:${height}px;max-width:100%;box-sizing:border-box;border:2px dashed currentColor;border-radius:6px;opacity:0.3`
  return el
}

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
  _preview: Preview | undefined
  _overZone = false

  constructor(container: HTMLElement, options: SortableOptions = {}) {
    // Without a handle the whole list would be a place where a finger cannot scroll the page.
    if (!options.handle) options = { holdDelay: { touch: 250 }, touchAction: 'manipulation', ...options }
    super(container, options, false)
    drops.visit = visit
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
    ].filter((el) => !isOurs(el)))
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
    const { autoScroll: scroll = true, modifiers, overlay, droppable, data } = this._list
    // The pointer sets the pace, not a transition of the page.
    if (!overlay) item.style.transition = 'none'
    const { x, y } = readPlacement(item, this._place)
    this._origin = { x, y }
    // Custom geometry knows nothing of the page, and is never mixed with real measurements.
    if (!this._list.rectChecker)
      this._space.capture(
        item,
        this._place,
        () => this._invalidate(),
        overlay ? null : () => ({ x: this._place.x - x, y: this._place.y - y }),
      )
    if (overlay) this._preview = overlay(item, this._space.turn + this._place.rest)
    else item.style.willChange = 'transform'
    if (!this._list.handle) item.style.cursor = 'grabbing'
    this._scroller = scroll ? autoScroll(scroll === true ? undefined : scroll) : null
    const { width, height } = this.getRect(item)
    const { scaleX, scaleY } = this._space
    this._context = {
      element: item,
      position: { x, y },
      startPosition: { x, y },
      velocity: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      size: { width: width / scaleX, height: height / scaleY },
      scale: { x: scaleX, y: scaleY },
      onScroll: () => {
        this._space.follow()
        // What is under the pointer may have moved even if the item did not.
        this._invalidate()
        this._flush()
      },
    }
    this._scroller?.onStart(this._context)
    runModifiers(modifiers, 'onStart', this._context)
    this._overZone = false
    if (droppable)
      drops.manager?.onDragStart(item, { data: data?.(item), aria: this._aria, onMoved: () => this._invalidate() })
  }

  _onMove(e: InteractionEvent): void {
    const s = this._sort
    if (!s) return
    const { total, current, velocity, delta } = e.pointers[0]
    const { _place: place, _space: space, _context: context } = this
    const moved = space.toLocal(total.x, total.y)
    const { group, modifiers, droppable } = this._list
    const free = group || droppable || this._preview
    const start = s.rects[s.from]
    // Item rects were read at the start, so compare in content space, where scrolling is no movement.
    const at = middle(start)
    let x = this._axis === 'y' && !free ? 0 : moved.x
    let y = this._axis === 'x' && !free ? 0 : moved.y
    context.pointer = current
    if (modifiers?.length) {
      Object.assign(context.position, { x: this._origin.x + x, y: this._origin.y + y })
      Object.assign(context.velocity, velocity)
      Object.assign(context.delta, delta)
      const { position } = applyModifiers(modifiers, context)
      x = position.x - this._origin.x
      y = position.y - this._origin.y
    }
    place.x = this._origin.x + x
    place.y = this._origin.y + y
    if (this._preview) {
      const seen = space.toScreen(x, y)
      this._preview.move(seen.x, seen.y)
    } else writePlacement(s.item, place)
    this._scroller?.modify(context)
    // One of those may have ended it.
    if (this._sort !== s) return

    const seen = { x: at.x + total.x, y: at.y + total.y }
    const over = listAt(s, seen, this)
    if (droppable && drops.manager) {
      const rect = () => this._preview?.element.getBoundingClientRect() ?? this.getRect(s.item)
      drops.manager.onDragMove(s.item, current, undefined, rect, (over ?? this).container)
      if (this._sort !== s) return
      this._overZone = !!drops.manager.zoneOf(s.item)
      if (this._overZone) {
        this._setTarget(null, -1)
        this._setIndex(s.from)
        return
      }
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
    const s = this._sort
    const { modifiers, droppable } = this._list
    runModifiers(modifiers, 'onEnd', this._context)
    const zones = droppable && s ? drops.manager : null
    // Read now, as the sort ends before the zone hears of the drop, and puts the item back.
    const rect = zones && (this._preview?.element.getBoundingClientRect() ?? this.getRect(s!.item))
    const inside = (s?.target ?? this).container
    this._drop(e.cancelled)
    if (!zones) return
    if (e.cancelled || !this._overZone) zones.onDragCancel(s!.item)
    else zones.onDragEnd(s!.item, e.pointers[0].current, undefined, () => rect!, inside)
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
    const members = group
      ? [...groups.get(group)!].filter(
          (m) => !item.contains(m.container) && (m === this || m._list.accept?.(item, this) !== false),
        )
      : []
    if (members.length > 1) s.stopWatching = watch(s.containers, members, () => this._invalidate())
    if (this._aria) {
      setDraggingAttrs(item, true)
      const all = this.getItems()
      const place = all.indexOf(item)
      announce(getMessages().pickedUp(this._labelOf(item, place), place + 1, all.length), item)
    }
    const { onSortStart } = this._list
    if (onSortStart) {
      const all = this.getOrder()
      safely(() => onSortStart({ item, index: all.indexOf(item), items: all }))
    }
    // A sort with keys never becomes an interaction of the engine, which would tell of it.
    if (keyboard && this._sort === s) notify('onStart', this._createEvent(new PointerEvent('pointermove')), this)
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
    if (axis === 'xy' || this._list.swap) return this._nearest(middles, at)
    // What holds the item inside the list lets it get level with the last one, and no further.
    const held = !!this._list.modifiers?.length
    let index = 0
    middles.forEach((m, i) => {
      const past = reversed ? m[axis] - at[axis] : at[axis] - m[axis]
      if (i !== own && (past > 0 || (held && i > own && past === 0))) index++
    })
    return index
  }

  /** Where an item from another container would go. */
  _slotAt(at: Point, s: Visit): number {
    const axis = this._axis
    const rtl = this._rtl
    const all = this.getItems()
    if (axis === 'xy') {
      // The placeholder reflows a grid, so finding a place among moved items could go back and forth.
      const entering = s.slots?.grid !== this
      if (entering) {
        // In the list it leaves, the placeholder may be what holds this grid in place.
        s.target?.container.querySelector(`.${PLACEHOLDER}`)?.remove()
        for (const m of s.containers.keys()) s.containers.set(m, m._box())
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

  /** Where the list can be seen. */
  _box(seen: Map<Element, Box | undefined> = new Map()): Box {
    return this._list.rectChecker?.(this.container) ?? visibleBox(this.container, seen)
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
    if (this._list.swap) {
      const newIndex = items.indexOf(seen[at])
      items[oldIndex] = seen[at]
      items[newIndex] = item
      return { oldIndex, newIndex, items }
    }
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
      el.style.transition = duration ? `transform ${duration}ms ${this._list.easing ?? EASE}` : 'none'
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
    if (this._list.swap) {
      const trade = (i: number, to: number) => {
        const x = axis === 'y' ? 0 : middles[to].x - middles[i].x
        move(i, x, axis === 'x' ? 0 : middles[to].y - middles[i].y)
      }
      if (was !== a) trade(was, was)
      if (b !== a) trade(b, a)
      if (keyboard || this._preview) trade(a, b)
      return
    }
    for (let i = Math.min(was, b); i <= Math.max(was, b); i++) {
      if (i !== a) moveTo(i, step > 0 ? (i > a && i <= b ? i - 1 : i) : i >= b && i < a ? i + 1 : i)
    }
    if (!keyboard && !this._preview) return
    moveTo(a, b)
    if (keyboard) item.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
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
    this._placeholder ??= placeholderOf(s.rects[s.from])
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
    const { _preview: preview } = this
    this._preview = undefined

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
    } else if (updateDOM && newIndex !== oldIndex && this._list.swap) {
      const other = list[oldIndex]
      const next = other.nextSibling === item ? other : other.nextSibling
      const { parentElement } = other
      insert(other, item, item.parentElement!)
      insert(item, next, parentElement!)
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
    if (preview) {
      Object.assign(item.style, { zIndex, position })
      preview.end(this._destroyed || !item.isConnected ? null : item)
    } else host._settle(item, before, { zIndex, position }, updateDOM || cancelled)
    if (host._destroyed) host._settling?.()
    if (s.keyboard) {
      const event = this._createEvent(new PointerEvent('pointermove'))
      event.cancelled = cancelled
      notify('onEnd', event, this)
    }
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
      animation = item.animate([{ transform: `translate(${x}px, ${y}px)${rest}` }, {}], {
        duration,
        easing: this._list.easing ?? EASE,
      })
      animation.onfinish = end
    }
    if (placed) play()
    // The framework renders the new order in a microtask, before the next frame.
    else requestAnimationFrame(play)
  }

  _keyDown(e: KeyboardEvent): void {
    const { keyboard = this._aria, handle, group } = this._list
    const action = keyboard && this._enabled && keyAction(e, keyboard)
    if (!action) return
    const s = this._sort
    const toggles = action === 'toggle'
    if (!s) {
      const item = this._itemOf(e.target)
      if (toggles && item && isGrip(e.target as Element, item, handle)) {
        stop(e)
        if (!e.repeat) this._lift(item, true)
      }
      return
    }
    if (!s.keyboard) return
    stop(e)
    if (typeof action === 'string') {
      if (!e.repeat) this._drop(!toggles)
      return
    }

    const axis = this._axis
    const [dx, dy] = action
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

/** Keep the boxes of some lists up to date while the page scrolls. */
function watch(boxes: Map<Sortable, Box>, lists: Sortable[], moved: () => void): AbortController {
  const measure = () => {
    const seen = new Map<Element, Box | undefined>()
    for (const m of lists) boxes.set(m, m._box(seen))
  }
  const again = () => {
    measure()
    moved()
  }
  measure()
  return listen(window, { scroll: again, resize: again }, { passive: true, capture: true })
}

/** A `Draggable` that can be dropped into lists. */
export class Guest implements Visit {
  target: Sortable | null = null
  containers = new Map<Sortable, Box>()
  slots: Visit['slots']
  _index = -1
  _placeholder: HTMLElement | undefined
  _watching: AbortController
  _at: Point | undefined
  _el: HTMLElement
  _data: unknown

  constructor(el: HTMLElement, group: string, data: unknown) {
    this._el = el
    this._data = data
    const lists = [...(groups.get(group) ?? [])].filter(
      (m) => !el.contains(m.container) && m._list.accept?.(el, null, data) !== false,
    )
    this._watching = watch(this.containers, lists, () => this._at && this.move(this._at))
  }

  /** Returns the list it is over. */
  move(at: Point): HTMLElement | undefined {
    this._at = at
    const over = listAt(this, at) ?? null
    const index = over ? over._slotAt(at, this) : -1
    if (over !== this.target) {
      for (const [list, on] of [
        [this.target, false],
        [over, true],
      ] as const)
        mark(list?.container, list?._list.hoverClass ?? 'sortable-hover', on)
      if (over !== this.slots?.grid) this.slots = undefined
    } else if (index === this._index) return over?.container
    this.target = over
    this._index = index
    if (over) {
      over._insert((this._placeholder ??= placeholderOf(this._el.getBoundingClientRect())), index)
      if (over._aria) announce(getMessages().movedTo(index + 1, over.getItems().length + 1), this._el)
    } else this._placeholder?.remove()
    return over?.container
  }

  /** @param at where it is dropped, or null when it is not */
  end(at: Point | null): { container: HTMLElement; item: HTMLElement | null } | undefined {
    if (at) this.move(at)
    const { target, _index: newIndex, _el: source, _data: data } = this
    this._watching.abort()
    this._placeholder?.remove()
    mark(target?.container, target?._list.hoverClass ?? 'sortable-hover', false)
    if (!at || !target) return
    const { updateDOM = true, onAdd, id } = target._list
    const item = updateDOM ? copyOf(source) : source
    if (updateDOM) {
      target._insert(item, newIndex)
      target.refresh()
    }
    safely(() => onAdd?.({ item, source, data, from: null, to: target, oldIndex: -1, newIndex, itemId: id?.(item) }))
    const list = target.getOrder()
    if (updateDOM) safely(() => target._emitEnd(item, -1, newIndex, list))
    if (target._aria) announce(getMessages().dropped(target._labelOf(item, newIndex), newIndex + 1, list.length), item)
    return { container: target.container, item: updateDOM && item.isConnected ? item : null }
  }
}

const visit = (el: HTMLElement, group: string, data: unknown) => new Guest(el, group, data)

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
