// Sortable lists and grids, with transfers between containers that share a `group`

import { Pointrix, styleSurface } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import { prefersReducedMotion } from './types'
import type { ModifierContext, Point } from './types'
import { arrow, clamp, find, inHandle, isGrip, listen, stop } from './dom'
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
  /** Rects of the containers this item can also go to. */
  containers: Map<Sortable, DOMRect>
  stopWatching?: AbortController
}

const middle = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
const gapOf = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

/** One pointer engine on the container serves every item, so long lists cost no more than short ones. */
export class Sortable extends Pointrix {
  readonly container: HTMLElement
  _sort: Sort | null = null
  _list: SortableOptions
  _known = new Set<HTMLElement>()
  _itemsCache: HTMLElement[] | null = null
  _pressed: HTMLElement | null = null
  _placeholder: HTMLElement | null = null
  _settling: (() => void) | undefined
  _keys: AbortController
  _watcher: MutationObserver
  _space = new Space()
  _place: Placement = { x: 0, y: 0, rest: '' }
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
      focusout: () => this._sort?.keyboard && this._drop(false),
    })
    // Frameworks add and remove items without telling us.
    this._watcher = new MutationObserver(() => this._sort || this.refresh())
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
    this._itemsCache = null
    const items = this.getItems()
    const gone = new Set(this._known)
    items.forEach((el, i) => {
      const isNew = !gone.delete(el)
      if (isNew) {
        this._known.add(el)
        styleSurface(el, this._list.touchAction)
        if (!this._list.handle) el.style.cursor = 'grab'
      }
      if (this._aria) setSortableItemAttrs(el, i, items.length, isNew)
    })
    for (const el of gone) this._forget(el)
  }

  _forget(el: HTMLElement): void {
    this._known.delete(el)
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

  _onPointer(): void {
    this._settling?.()
  }

  _onStart(): void {
    const item = this._pressed!
    this._lift(item, false)
    const { x, y } = readPlacement(item, this._place)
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
    place.x = x
    place.y = y
    writePlacement(s.item, place)
    this._context.pointer = current
    this._scroller?.modify(this._context)

    const seen = { x: at.x + total.x, y: at.y + total.y }
    for (const [member, r] of s.containers) {
      if (member._enabled && seen.x >= r.left && seen.x <= r.right && seen.y >= r.top && seen.y <= r.bottom) {
        this._setTarget(member, member._slotAt(seen))
        this._setIndex(s.from)
        return
      }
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
    const items = this.getOrder()
    const index = items.indexOf(item)
    const rects = items.map((el) => this.getRect(el))
    const { group, dragClass = 'sortable-dragging', dragZIndex = '9999' } = this._list
    const first = rects[0]
    const last = rects.at(-1)!
    const s: Sort = (this._sort = {
      item,
      from: index,
      to: index,
      items,
      rects,
      shifts: [],
      reversed: this._axis === 'x' ? last.left < first.left : this._axis === 'y' && last.top < first.top,
      keyboard,
      position: item.style.position,
      target: null,
      targetIndex: -1,
      containers: new Map(),
    })

    if (dragClass) item.classList.add(dragClass)
    if (dragZIndex) {
      item.style.zIndex = dragZIndex
      if (getComputedStyle(item).position === 'static') item.style.position = 'relative'
    }
    const others = group ? [...groups.get(group)!].filter((m) => m !== this) : []
    if (others.length) {
      const measure = () => {
        for (const m of others) s.containers.set(m, m.getRect(m.container))
      }
      measure()
      s.stopWatching = listen(window, { scroll: measure, resize: measure }, { passive: true, capture: true })
    }
    if (this._aria) {
      setDraggingAttrs(item, true)
      announce(getMessages().pickedUp(this._labelOf(item, index), index + 1, items.length))
    }
  }

  _labelOf(item: HTMLElement, index: number): string {
    return item.getAttribute('aria-label') || item.textContent?.trim() || `Item ${index + 1}`
  }

  _nearest(rects: DOMRect[], at: Point): number {
    let best = -1
    let nearest = Infinity
    rects.forEach((r, i) => {
      const distance = gapOf(middle(r), at)
      if (distance < nearest) {
        nearest = distance
        best = i
      }
    })
    return best
  }

  _indexAt(at: Point): number {
    const { rects, from: own, reversed } = this._sort!
    const axis = this._axis
    if (axis === 'xy') return this._nearest(rects, at)
    let index = 0
    rects.forEach((r, i) => {
      const past = at[axis] - middle(r)[axis]
      if (i !== own && (reversed ? past < 0 : past > 0)) index++
    })
    return index
  }

  /** Where an item from another container would go. */
  _slotAt(at: Point): number {
    const rects = this.getItems().map((el) => this.getRect(el))
    const axis = this._axis
    if (axis === 'xy') {
      const near = this._nearest(rects, at)
      return near < 0 ? 0 : near + (at.x > middle(rects[near]).x ? 1 : 0)
    }
    const rtl = axis === 'x' && getComputedStyle(this.container).direction === 'rtl'
    const index = rects.findIndex((r) => (rtl ? at[axis] > middle(r)[axis] : at[axis] < middle(r)[axis]))
    return index < 0 ? rects.length : index
  }

  _setIndex(index: number): void {
    const s = this._sort!
    const to = clamp(index, 0, s.items.length - 1)
    if (to === s.to) return
    s.to = to
    this._shift()
    const { onSort, id } = this._list
    onSort?.({
      item: s.item,
      oldIndex: s.from,
      newIndex: to,
      items: s.items,
      oldId: id?.(s.item),
      newId: id?.(s.items[to]),
      order: id && s.items.map(id),
    })
    if (this._aria) announce(getMessages().movedTo(to + 1, s.items.length))
  }

  /** Make room at the new place. */
  _shift(): void {
    const s = this._sort!
    const { rects, items, item, from: a, to: b, keyboard, reversed, shifts } = s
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
      if ((shifts[i] ?? (x || y ? '' : shift)) === shift) return
      shifts[i] = shift
      items[i].style.transition = duration ? `transform ${duration}ms ${EASE}` : ''
      items[i].style.transform = shift
    }
    items.forEach((_, i) => {
      const own = i === a
      if (own && !keyboard) return
      const slot = own ? b : step > 0 ? (i > a && i <= b ? i - 1 : i) : i >= b && i < a ? i + 1 : i
      if (slot === i) move(i, 0, 0)
      else if (axis === 'xy') {
        const to = middle(rects[slot])
        const at = middle(rects[i])
        move(i, to.x - at.x, to.y - at.y)
      } else {
        const by = own ? rects[b][far] - rects[a][far] : gap
        move(i, by, by)
      }
    })
    if (keyboard) item.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  _duration(): number {
    return prefersReducedMotion() ? 0 : (this._list.animationDuration ?? 200)
  }

  _setTarget(target: Sortable | null, index: number): void {
    const s = this._sort!
    if (s.target === target && s.targetIndex === index) return
    const { hoverClass = 'sortable-hover' } = this._list
    if (s.target !== target && hoverClass) {
      s.target?.container.classList.remove(hoverClass)
      target?.container.classList.add(hoverClass)
    }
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
    target.container.insertBefore(this._placeholder, items[index] ?? null)
    if (this._aria) announce(getMessages().movedTo(index + 1, items.length + 1))
  }

  _drop(cancelled: boolean): void {
    const s = this._sort
    if (!s) return
    const { item, from: oldIndex, items: order, targetIndex } = s
    const target = cancelled ? null : s.target
    const { dragClass = 'sortable-dragging', updateDOM = true, id, handle, onRemove, onSortCancel } = this._list
    const label = this._labelOf(item, oldIndex)
    const before = this._list.rectChecker ? null : item.getBoundingClientRect()
    const focused = document.activeElement as HTMLElement | null

    this._setTarget(null, -1)
    this._sort = this._placeholder = null
    s.stopWatching?.abort()
    if (dragClass) item.classList.remove(dragClass)
    if (this._aria) setDraggingAttrs(item, false)
    item.style.willChange = ''
    if (!handle) item.style.cursor = 'grab'
    for (const el of order) el.style.transition = el.style.transform = ''

    const list = target ? target.getOrder() : order
    const newIndex = target ? Math.min(targetIndex, list.length) : cancelled ? oldIndex : s.to
    // What the item goes in front of, before the lists change.
    const next = target ? list[newIndex] : list[newIndex + (newIndex > oldIndex ? 1 : 0)]
    if (!target) list.splice(oldIndex, 1)
    list.splice(newIndex, 0, item)
    if (updateDOM && (target || newIndex !== oldIndex)) {
      const last = list[list.length - 2]
      const parent = target ? target.container : last.parentElement!
      insert(item, next ?? (target ? null : last.nextSibling), next?.parentElement ?? parent)
      this.refresh()
      target?.refresh()
    }

    if (cancelled) onSortCancel?.(item)
    else if (target) {
      const itemId = id?.(item) ?? target._list.id?.(item)
      const transfer = { item, from: this as Sortable, to: target, oldIndex, newIndex, itemId }
      onRemove?.(transfer)
      target._list.onAdd?.(transfer)
      target._emitEnd(item, -1, newIndex, list)
    } else this._emitEnd(item, oldIndex, newIndex, list)

    if (this._aria) {
      const { dragCancelled, dropped } = getMessages()
      announce(cancelled ? dragCancelled : dropped(label, newIndex + 1, list.length))
    }
    if (focused && item.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true })
    this._settle(item, before, s.position, updateDOM || cancelled)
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
  _settle(item: HTMLElement, before: DOMRect | null, position: string, placed: boolean): void {
    const duration = this._duration()
    let animation: Animation | undefined
    const end = (this._settling = () => {
      if (this._settling !== end) return
      this._settling = undefined
      animation?.cancel()
      item.style.zIndex = ''
      item.style.position = position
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
      animation = item.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration,
        easing: EASE,
      })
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
        this._lift(item, true)
      }
      return
    }
    const direction = arrow(e.key)
    if (!s.keyboard || !(toggles || direction || e.key === 'Escape')) return
    stop(e)
    if (!direction) {
      this._drop(!toggles)
      return
    }

    const axis = this._axis
    const [dx, dy] = direction
    const along = axis === 'y' ? dy : axis === 'x' ? dx : dx || dy
    if (!along && group) this._hop(dx || dy)
    else if (s.target) this._setTarget(s.target, clamp(s.targetIndex + along, 0, s.target.getItems().length))
    else if (axis === 'xy' && dy) {
      // The nearest item of the next row.
      const here = middle(s.rects[s.to])
      const beyond = (r: DOMRect) => (middle(r).y - here.y) * dy > r.height / 2
      const rows = s.rects.map((r) => (beyond(r) ? r : new DOMRect(1e6, 1e6)))
      const next = this._nearest(rows, here)
      if (beyond(s.rects[next])) this._setIndex(next)
    } else this._setIndex(s.to + (s.reversed ? -along : along))
  }

  /** Take the item to the next container in a direction, for keyboard users. */
  _hop(direction: number): void {
    const s = this._sort!
    const side = this._axis === 'x' ? 'top' : 'left'
    const all: Array<[Sortable, DOMRect]> = [[this, this.getRect(this.container)], ...s.containers]
    const row = all.filter(([m]) => m === this || m._enabled).sort((a, b) => a[1][side] - b[1][side])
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

  /** Update options in place. */
  updateOptions(partial: Partial<SortableOptions>): void {
    // Undo with the old options what refresh does again with the new ones.
    const rebuild = !this._sort && ['handle', 'items', 'touchAction', 'aria'].some((k) => k in partial)
    if (rebuild) for (const el of this._known) this._forget(el)
    super.updateOptions(partial)
    Object.assign(this._list, partial)
    if ('group' in partial) {
      this._leave()
      this._join(partial.group)
    }
    if (rebuild) {
      this._watcher.disconnect()
      this._observe()
      this.refresh()
    }
  }

  destroy(): void {
    this.cancel()
    super.destroy()
    this._settling?.()
    this._keys.abort()
    this._watcher.disconnect()
    for (const el of this._known) this._forget(el)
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
