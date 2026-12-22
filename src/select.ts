// Choosing several things: by clicking, with Shift, or with a box drawn around them

import { find, listen, mark } from './dom'
import { Pointrix } from './nano'
import type { InteractionEvent, PointrixOptions } from './nano'

export interface SelectOptions extends PointrixOptions {
  /** CSS selector for what can be chosen. */
  items: string
  /** Class on what is chosen (default 'selected'). */
  selectedClass?: string
  /** Class on the box. With one it has no colours of its own. */
  boxClass?: string
  /** Whether the box takes what it touches (default), or only what is all inside. */
  hit?: 'touch' | 'inside'
  onSelect?: (items: HTMLElement[]) => void
}

export class Selectable extends Pointrix {
  _select: SelectOptions
  _chosen = new Set<HTMLElement>()
  _before = new Set<HTMLElement>()
  _box: HTMLElement | undefined
  _rects: Array<[HTMLElement, DOMRect]> = []
  _clicks: AbortController
  /** Pressed with Shift while it was chosen. */
  _leaving: HTMLElement | undefined

  constructor(element: HTMLElement, options: SelectOptions) {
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

  _itemAt(e: Event): HTMLElement | null {
    const target = e.target as Element
    const { items, ignoreFrom } = this._select
    const item = ignoreFrom && target.closest(ignoreFrom) ? null : target.closest<HTMLElement>(items)
    return item && this._element.contains(item) ? item : null
  }

  _wants(e: PointerEvent): boolean {
    return !this._itemAt(e)
  }

  _onStart(e: InteractionEvent): void {
    this._before = new Set(this._chosen)
    this._rects = Array.from(this._element.querySelectorAll<HTMLElement>(this._select.items), (el) => [
      el,
      el.getBoundingClientRect(),
    ])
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

  /** What is chosen, in the order of the page. */
  get selected(): HTMLElement[] {
    return [...this._chosen].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  }

  /** Choose these, and nothing else. */
  select(items: Iterable<HTMLElement>): void {
    const next = new Set(items)
    const { selectedClass = 'selected', onSelect } = this._select
    let changed = false
    for (const el of this._chosen) {
      if (next.has(el)) continue
      mark(el, selectedClass, false)
      changed = true
    }
    for (const el of next) {
      if (this._chosen.has(el)) continue
      mark(el, selectedClass, true)
      changed = true
    }
    this._chosen = next
    if (changed) onSelect?.(this.selected)
  }

  /** Add one, or take it out. */
  toggle(item: HTMLElement): void {
    const next = new Set(this._chosen)
    if (!next.delete(item)) next.add(item)
    this.select(next)
  }

  updateOptions(partial: Partial<SelectOptions>): void {
    const { onTap: _, ...rest } = partial
    super.updateOptions(rest)
    const was = this._select.selectedClass ?? 'selected'
    Object.assign(this._select, partial)
    const now = this._select.selectedClass ?? 'selected'
    if (was === now) return
    for (const el of this._chosen) {
      mark(el, was, false)
      mark(el, now, true)
    }
  }

  destroy(): void {
    super.destroy()
    this._box?.remove()
    this._clicks.abort()
    for (const el of this._chosen) mark(el, this._select.selectedClass ?? 'selected', false)
    this._chosen.clear()
  }
}

/** Let the things in an element be chosen, given itself or by selector. */
export function selectable(element: HTMLElement | string, options: SelectOptions): Selectable {
  return new Selectable(find(element), options)
}

export default selectable
