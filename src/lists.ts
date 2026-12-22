// Dropping a `Draggable` into sortable lists, as from a palette of tools

import { announce, copyOf, getMessages } from './aria'
import { mark, safely } from './dom'
import { groups, listAt, placeholderOf, watch } from './sortable-core'
import type { Sortable, Visiting } from './sortable-core'
import type { Point } from './types'
import type { Box } from './visible'

/** A `Draggable` that can be dropped into lists. */
export class Guest implements Visiting {
  target: Sortable | null = null
  containers = new Map<Sortable, Box>()
  slots: Visiting['slots']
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

/** One drag that may end in a list. */
export type Visit = (el: HTMLElement, data: unknown) => Guest

/** Every `Sortable` of a group, for the `into` option of a `Draggable`. */
export const lists =
  (group: string): Visit =>
  (el, data) =>
    new Guest(el, group, data)

export default lists
