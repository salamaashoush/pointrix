// Choosing several things: by clicking, with Shift, or with a box drawn around them

import { find, listen, mark } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'
import type { Scene } from './scene'

export interface SelectOptions<T extends object = HTMLElement> extends PointrixOptions {
  /** What can be chosen: a CSS selector, or a `scene` of drawn things. */
  items: string | Scene<T>
  /** Class on what is chosen (default 'selected'). */
  selectedClass?: string
  /** Class on the box. With one it has no colours of its own. */
  boxClass?: string
  /** Whether the box takes what it touches (default), or only what is all inside. */
  hit?: 'touch' | 'inside'
  onSelect?: (items: T[]) => void
}

export class Selectable<T extends object = HTMLElement> extends Pointrix {
  _select: SelectOptions<T>
  _chosen = new Set<T>()
  _before = new Set<T>()
  _box: HTMLElement | undefined
  _rects: Array<[T, DOMRect]> = []
  _clicks: AbortController
  /** Pressed with Shift while it was chosen. */
  _leaving: T | undefined

  constructor(element: HTMLElement, options: SelectOptions<T>) {
    super(element, {
      ...options,
      onTap: (e) => {
        if (!e.shiftKey) this.select([])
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
          if (e.shiftKey) {
            // One that is chosen may be about to be dragged, so it only goes with a click.
            this._leaving = this._chosen.has(item) ? item : undefined
            if (!this._leaving) this.toggle(item)
          }
          // One of several that are chosen: they may be about to move together.
          else if (!this._chosen.has(item)) this.select([item])
        },
        // Does not come after a drag.
        click: (e) => {
          const item = this._itemAt(e)
          if (item && e.shiftKey && item === this._leaving) this.toggle(item)
          this._leaving = undefined
          if (item && !e.shiftKey && this._enabled && e.detail) this.select([item])
        },
      },
      { capture: true },
    )
  }

  _itemAt(e: MouseEvent): T | null {
    const target = e.target as Element
    const { items, ignoreFrom } = this._select
    if (ignoreFrom && target.closest(ignoreFrom)) return null
    if (typeof items !== 'string') return items.at(e.clientX, e.clientY)
    const item = target.closest<HTMLElement>(items)
    return item && this._element.contains(item) ? (item as unknown as T) : null
  }

  _all(): Array<[T, DOMRect]> {
    const { items } = this._select
    if (typeof items !== 'string') return items.objects.map((o) => [o, items.rect(o)])
    return Array.from(this._element.querySelectorAll<HTMLElement>(items), (el) => [
      el as unknown as T,
      el.getBoundingClientRect(),
    ])
  }

  _mark(item: T, on: boolean, name = this._select.selectedClass ?? 'selected'): void {
    if (typeof this._select.items === 'string') mark(item as unknown as HTMLElement, name, on)
  }

  _wants(e: PointerEvent): boolean {
    return !this._itemAt(e)
  }

  _onStart(e: InteractionEvent): void {
    this._before = new Set(this._chosen)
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
    this.select(e.shiftKey ? [...this._before, ...hit] : hit)
  }

  _onEnd(_e: InteractionEvent, revert: boolean): void {
    this._box?.remove()
    if (revert) this.select([...this._before])
  }

  /** What is chosen, in the order of the page or of the drawing. */
  get selected(): T[] {
    const { items } = this._select
    if (typeof items !== 'string') return items.objects.filter((o) => this._chosen.has(o))
    const { DOCUMENT_POSITION_FOLLOWING: after } = Node
    return [...this._chosen].sort((a, b) =>
      (a as unknown as Node).compareDocumentPosition(b as unknown as Node) & after ? -1 : 1,
    )
  }

  /** Choose these, and nothing else. */
  select(items: Iterable<T>): void {
    const next = new Set(items)
    let changed = false
    for (const it of this._chosen) {
      if (next.has(it)) continue
      this._mark(it, false)
      changed = true
    }
    for (const it of next) {
      if (this._chosen.has(it)) continue
      this._mark(it, true)
      changed = true
    }
    this._chosen = next
    if (changed) this._select.onSelect?.(this.selected)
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
    for (const el of this._chosen) this._mark(el, false)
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
