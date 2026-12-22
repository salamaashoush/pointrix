// Choosing several things: by clicking, with Shift, or with a box drawn around them

import { clearItemAttrs, setItemAttrs } from './aria'
import { find, listen, mark, stop } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Scene } from './scene'
import type { Placed } from './types'

export interface SelectOptions<T extends object = HTMLElement> extends PointrixOptions {
  /** What can be chosen: a CSS selector, or a `scene` of drawn things. */
  items: string | Scene<T>
  /** Class on what is chosen (default 'selected'). */
  selectedClass?: string
  /** Class on the box. With one it has no colours of its own. */
  boxClass?: string
  /** Whether the box takes what it touches (default), or only what is all inside. */
  hit?: 'touch' | 'inside'
  /**
   * The group that an item, or another group, is in. Null for none. Any object or name of yours will do.
   * Things in a group are then chosen together. A double click goes into it, and Ctrl or Cmd takes the item itself.
   */
  parent?: (it: T | Unit) => Unit | null | undefined
  /**
   * Let the items take the focus, and be chosen with Space or Enter, with Shift for several (default true). Enter
   * on a group that is chosen goes into it, and Escape goes out again. Drawn things need a `label` in their scene.
   */
  aria?: boolean
  /** What is chosen changed, or the group in which one chooses. */
  onSelect?: (items: T[]) => void
}

/** Whatever you know a group by. */
export type Unit = object | string | number

export class Selectable<T extends object = HTMLElement> extends Pointrix {
  _select: SelectOptions<T>
  _chosen = new Set<T>()
  _before = new Set<T>()
  _box: HTMLElement | undefined
  _rects: Array<[T, DOMRect]> = []
  _clicks: AbortController
  _keys: AbortController
  _watcher: MutationObserver | undefined
  _known = new Set<HTMLElement>()
  /** Pressed with Shift while they were chosen. */
  _leaving: T[] | undefined
  /** The group that was gone into. */
  _scope: Unit | null = null
  /** Called whenever something else is chosen, before `onSelect`. */
  _followers = new Set<() => void>()
  /** Elements that lie over the items but are none, such as a frame with handles. */
  _over = new Set<Element>()

  constructor(element: HTMLElement, options: SelectOptions<T>) {
    super(element, {
      ...options,
      onTap: (e) => {
        if (!e.shiftKey) {
          this._scope = null
          this.select([])
        }
        this._select.onTap?.(e)
      },
    })
    this._select = { ...options }
    this.priority = 1
    this._maxPointers = 1
    this._clicks = listen(
      element,
      {
        pointerdown: (e) => {
          const item = this._itemAt(e)
          if (!item || e.button || !this._enabled) return
          const all = this._reach(item, e)
          if (e.shiftKey) {
            // What is chosen may be about to be dragged, so it only goes with a click.
            this._leaving = all.every((it) => this._chosen.has(it)) ? all : undefined
            if (!this._leaving) this.select([...this._chosen, ...all])
          }
          // One of several that are chosen: they may be about to move together.
          else if (!this._chosen.has(item)) this.select(all)
        },
        // Does not come after a drag.
        click: (e) => {
          const item = this._itemAt(e)
          const leaving = this._leaving
          this._leaving = undefined
          if (!item || !this._enabled) return
          if (e.shiftKey) {
            if (leaving?.includes(item)) this.select([...this._chosen].filter((it) => !leaving.includes(it)))
          } else if (e.detail) this.select(this._reach(item, e))
        },
        dblclick: (e) => {
          const item = this._itemAt(e)
          const unit = item && this._unitOf(item)
          if (!item || !unit || unit === item || !this._enabled) return
          // The item itself is not meant yet, such as a text that opens by a double click.
          e.stopPropagation()
          this._scope = unit as Unit
          this._show(this._leaves(this._unitOf(item)!))
        },
      },
      { capture: true },
    )
    this._keys = listen(element, { keydown: (e) => this._keyDown(e) })
    if (options.aria !== false && typeof options.items === 'string') {
      this._watcher = new MutationObserver(() => this._describe())
      this._watcher.observe(element, { childList: true, subtree: true })
      this._describe()
    }
  }

  /** Items can come and go. */
  _describe(): void {
    const all = new Set(this._items() as unknown as HTMLElement[])
    for (const el of this._known) {
      if (all.has(el)) continue
      clearItemAttrs(el)
      this._known.delete(el)
    }
    for (const el of all) {
      if (this._known.has(el)) continue
      this._known.add(el)
      setItemAttrs(el, this._chosen.has(el as unknown as T))
    }
  }

  /** The item that has the focus, and not something inside it. */
  _focused(e: KeyboardEvent): T | null {
    const { items } = this._select
    if (typeof items !== 'string') return items._of(e.target)
    const target = e.target as HTMLElement
    return target.matches(items) && !target.isContentEditable ? (target as unknown as T) : null
  }

  _keyDown(e: KeyboardEvent): void {
    if (this._select.aria === false || !this._enabled || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape') {
      if (this.out()) stop(e)
      return
    }
    const item = (e.key === ' ' || e.key === 'Enter') && this._focused(e)
    if (!item) return
    stop(e)
    const all = this._leaves(this._unitOf(item) ?? item)
    const chosen = all.every((it) => this._chosen.has(it))
    if (e.shiftKey)
      this.select(chosen ? [...this._chosen].filter((it) => !all.includes(it)) : [...this._chosen, ...all])
    else if (!chosen || this._chosen.size > all.length) this.select(all)
    else if (e.key === 'Enter' && this.into()) this.select(this._leaves(this._unitOf(item)!))
  }

  _itemAt(e: MouseEvent): T | null {
    const target = e.target as Element
    const { items, ignoreFrom } = this._select
    if (ignoreFrom && target.closest(ignoreFrom)) return null
    for (const el of this._over) if (el.contains(target)) return null
    if (typeof items !== 'string') return items.at(e.clientX, e.clientY)
    const item = target.closest<HTMLElement>(items)
    return item && this._element.contains(item) ? (item as unknown as T) : null
  }

  _all(): Array<[T, DOMRect]> {
    const { items } = this._select
    return this._items().map((it) => [
      it,
      typeof items === 'string' ? (it as unknown as HTMLElement).getBoundingClientRect() : items.rect(it),
    ])
  }

  _mark(item: T, on: boolean, name = this._select.selectedClass ?? 'selected'): void {
    if (typeof this._select.items !== 'string') return
    const el = item as unknown as HTMLElement
    mark(el, name, on)
    if (this._known.has(el)) setItemAttrs(el, on)
  }

  /** An item, and the groups around it, from the inside out. */
  _path(item: T | Unit): Array<T | Unit> {
    const { parent } = this._select
    const path: Array<T | Unit> = [item]
    for (let up = parent?.(item); up !== null && up !== undefined && !path.includes(up); up = parent!(up)) path.push(up)
    return path
  }

  /** What an item counts as where one chooses now: itself, or a group. Null if it is not in there. */
  _unitOf(item: T, scope = this._scope): T | Unit | null {
    const path = this._path(item)
    if (scope === null) return path.at(-1)!
    return path[path.indexOf(scope) - 1] ?? null
  }

  _leaves(unit: T | Unit): T[] {
    return this._items().filter((it) => this._path(it).includes(unit))
  }

  /** What is meant by a press on an item. */
  _reach(item: T, e: MouseEvent): T[] {
    if (!this._select.parent) return [item]
    if (e.ctrlKey || e.metaKey) {
      this._scope = (this._path(item)[1] as Unit) ?? null
      return [item]
    }
    // Out as far as it takes to have it inside.
    while (this._scope !== null && !this._unitOf(item)) this._scope = this._select.parent(this._scope) ?? null
    return this._leaves(this._unitOf(item)!)
  }

  _items(): T[] {
    const { items } = this._select
    if (typeof items !== 'string') return items.objects
    return Array.from(this._element.querySelectorAll<HTMLElement>(items)) as unknown as T[]
  }

  _wants(e: PointerEvent): boolean {
    const target = e.target as Element
    for (const el of this._over) if (el.contains(target)) return false
    return !this._itemAt(e)
  }

  _onStart(e: InteractionEvent): void {
    this._before = new Set(this._chosen)
    if (!e.shiftKey) this._scope = null
    this._rects = this._all()
    const { boxClass } = this._select
    const box = (this._box = document.createElement('div'))
    box.ariaHidden = 'true'
    box.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;${boxClass ? '' : 'border:1px solid #2563eb;background:#2563eb26'}`
    mark(box, boxClass, true)
    document.body.append(box)
    this._onMove(e)
  }

  _onMove(e: InteractionEvent): void {
    const { start, current } = e.pointers[0]
    const { x: ox, y: oy } = this.getOrigin()
    const left = Math.min(start.x, current.x) + ox
    const top = Math.min(start.y, current.y) + oy
    const right = Math.max(start.x, current.x) + ox
    const bottom = Math.max(start.y, current.y) + oy
    Object.assign(this._box!.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    })
    const inside = this._select.hit === 'inside'
    const hit = this._rects
      .filter(([, r]) =>
        inside
          ? r.left >= left && r.right <= right && r.top >= top && r.bottom <= bottom
          : r.left < right && r.right > left && r.top < bottom && r.bottom > top,
      )
      .map(([el]) => el)
    let all = hit
    if (this._select.parent) {
      const units = new Set(hit.map((it) => this._unitOf(it) ?? it))
      all = this._rects.map(([it]) => it).filter((it) => this._path(it).some((u) => units.has(u)))
    }
    this.select(e.shiftKey ? [...this._before, ...all] : all)
  }

  _onEnd(_e: InteractionEvent, revert: boolean): void {
    this._box?.remove()
    if (revert) this.select([...this._before])
  }

  /** What is chosen, in the order of the page or of the drawing. */
  get selected(): T[] {
    if (!this._chosen.size) return []
    return this._items().filter((it) => this._chosen.has(it))
  }

  /** The same, with a group in place of its items when all of them are chosen. */
  get units(): Array<T | Unit> {
    if (!this._select.parent) return this.selected
    const found = new Set<T | Unit>()
    for (const it of this.selected) {
      const unit = this._unitOf(it) ?? it
      found.add(unit === it || this._leaves(unit).every((o) => this._chosen.has(o)) ? unit : it)
    }
    return [...found]
  }

  /** The group that was gone into with a double click or `into()`, or null. */
  get scope(): Unit | null {
    return this._scope
  }

  /** All that is not chosen, for the `targets` of `guides` and the `obstacles` of `solid`. */
  get others(): Placed[] {
    const { items } = this._select
    const rest = this._items().filter((it) => !this._chosen.has(it))
    return typeof items === 'string' ? (rest as unknown as Element[]) : rest.map((it) => items.rect(it))
  }

  /** Look at the groups again after they changed. What is chosen stays so. */
  refresh(): void {
    if (this._scope !== null && !this._items().some((it) => this._path(it).includes(this._scope!))) this._scope = null
    this._show(this._chosen)
  }

  /** Go into the group that is chosen, as Enter does in design tools. Returns false if it is not one group. */
  into(): boolean {
    const [unit, more] = this.units
    if (!unit || more || this._items().includes(unit as T)) return false
    this._scope = unit as Unit
    this._show(this._chosen)
    return true
  }

  /** Go out of a group again, and choose all of it. Returns false if there is none to leave. */
  out(): boolean {
    const scope = this._scope
    if (scope === null) return false
    this._scope = this._select.parent?.(scope) ?? null
    this._show(this._leaves(scope))
    return true
  }

  /** Choose these, and nothing else. */
  select(items: Iterable<T>): void {
    const next = new Set(items)
    if (next.size === this._chosen.size && [...next].every((it) => this._chosen.has(it))) return
    this._show(next)
  }

  _show(items: Iterable<T>): void {
    const next = new Set(items)
    // Chosen from somewhere else, such as a list of layers.
    if (this._scope !== null && [...next].some((it) => !this._path(it).includes(this._scope!))) this._scope = null
    for (const it of this._chosen) if (!next.has(it)) this._mark(it, false)
    for (const it of next) if (!this._chosen.has(it)) this._mark(it, true)
    this._chosen = next
    for (const follow of this._followers) follow()
    this._select.onSelect?.(this.selected)
  }

  /** Add one, or take it out. */
  toggle(item: T): void {
    const next = new Set(this._chosen)
    if (!next.delete(item)) next.add(item)
    this.select(next)
  }

  updateOptions(partial: Partial<SelectOptions<T>>): void {
    const { onTap: _, ...rest } = partial
    super.updateOptions(rest)
    const was = this._select.selectedClass ?? 'selected'
    Object.assign(this._select, partial)
    const now = this._select.selectedClass ?? 'selected'
    if (was === now) return
    for (const el of this._chosen) {
      this._mark(el, false, was)
      this._mark(el, true, now)
    }
  }

  destroy(): void {
    super.destroy()
    this._box?.remove()
    this._clicks.abort()
    this._keys.abort()
    this._watcher?.disconnect()
    for (const el of this._chosen) this._mark(el, false)
    for (const el of this._known) clearItemAttrs(el)
    this._known.clear()
    this._chosen.clear()
  }
}

/** Let the things in an element be chosen, given itself or by selector. */
export function selectable<T extends object = HTMLElement>(
  element: HTMLElement | string,
  options: SelectOptions<T>,
): Selectable<T> {
  return new Selectable(find(element), options)
}

export default selectable
