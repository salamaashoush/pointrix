---
title: Sortable
description: Lists and grids that reorder, with items that move between them.
---

# Sortable

```ts
import { sortable } from 'pointrix/sortable'

sortable('#tasks', {
  id: (el) => el.dataset.id,
  onSortEnd: ({ order }) => save(order),
})
```

<!-- demo: board -->

Items of any size work, in columns, in rows, right to left, and in grids with `axis: 'xy'`. Items that are added or removed later are picked up by themselves.

## Options

| Option                     | Type                            | Default                            | Description                                                                                                                                |
| -------------------------- | ------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `items`                    | `string`                        | direct children                    | CSS selector for sortable items                                                                                                            |
| `axis`                     | `'x' \| 'y' \| 'xy'`            | `'y'`                              | Sort direction. `'xy'` is for grids and wrapping rows.                                                                                     |
| `updateDOM`                | `boolean`                       | `true`                             | Move the elements on drop. Set `false` when a framework renders the list.                                                                  |
| `autoScroll`               | `boolean \| AutoScrollOptions`  | `true`                             | Scroll the list and the page near their edges                                                                                              |
| `keyboard`                 | `boolean \| {keys?}`            | `true`                             | Sort with Space, arrows and Escape. Arrows across the list move to the next container of the `group`. `keys` replaces the keys.            |
| `holdDelay`, `touchAction` |                                 | `{ touch: 250 }`, `'manipulation'` | A finger scrolls the page, and sorts after a short hold. With a `handle` it sorts at once.                                                 |
| `handle`                   | `string`                        |                                    | CSS selector for a drag handle within each item                                                                                            |
| `animationDuration`        | `number`                        | `200`                              | Transition duration in ms for shifting items. Respects `prefers-reduced-motion` automatically.                                             |
| `easing`                   | `string`                        | ease out                           | CSS easing of the animations                                                                                                               |
| `dragClass`                | `string`                        | `'sortable-dragging'`              | CSS class on the item being dragged                                                                                                        |
| `hoverClass`               | `string`                        | `'sortable-hover'`                 | CSS class on a container receiving a grouped item                                                                                          |
| `dragZIndex`               | `string`                        | `'9999'`                           | z-index applied to the item being dragged. Pass `''` to skip.                                                                              |
| `group`                    | `string`                        |                                    | Group name: sortables sharing a group can exchange items                                                                                   |
| `accept`                   | `(item, from, data) => boolean` |                                    | Whether something of the group may come in. `from` is null for a `Draggable`.                                                              |
| `swap`                     | `boolean`                       | `false`                            | Trade places with the item it is dropped on, instead of moving the others up                                                               |
| `modifiers`                | `Modifier[]`                    |                                    | Run on the item while a pointer drags it, such as `restrict({ bounds: 'parent' })`                                                         |
| `droppable`                | `boolean`                       | `false`                            | Items can also be dropped on [drop zones](dropzone.md). The order then stays.                                                              |
| `data`                     | `(item) => unknown`             |                                    | What drop zones should know about an item                                                                                                  |
| `overlay`                  | `Overlay`                       |                                    | Drag a [copy in the top layer](overlay.md)                                                                                                 |
| `id`                       | `(el) => string`                |                                    | Map an item element to a stable string id. When set, sort events expose `oldId`, `newId`, and an `order: string[]` for easy state binding. |
| `rectChecker`              | `(el) => DOMRect`               |                                    | Custom geometry for items and container                                                                                                    |
| `aria`                     | `boolean`                       | `true`                             | Manage ARIA attributes and live announcements                                                                                              |

## Callbacks

| Callback            | When                                             |
| ------------------- | ------------------------------------------------ |
| `onSortStart`       | An item was picked up                            |
| `onSort`            | It reached a new place, and is still held        |
| `onSortEnd`         | It was dropped                                   |
| `onSortCancel`      | It was put back                                  |
| `onRemove`, `onAdd` | It went to another list. Each list gets its own. |

```ts
interface SortEvent {
  item: HTMLElement
  oldIndex: number
  newIndex: number
  items: HTMLElement[]
  oldId?: string // when `id` option is set
  newId?: string // when `id` option is set
  order?: string[] // current order as ids (when `id` is set)
}

interface SortTransferEvent {
  item: HTMLElement
  from: Sortable | null // null when a Draggable was dropped
  to: Sortable
  oldIndex: number
  newIndex: number
  itemId?: string // when either side has `id` set
  source?: HTMLElement // the Draggable, and its data
  data?: unknown
}
```

## Methods

```ts
const list = sortable('#tasks')

list.getOrder() // the elements, in order
list.move(0, 2)
list.refresh() // after a change it cannot see, such as a class that makes something an item
```

And [the methods every instance has](instances.md).

## Between lists

Lists with the same `group` exchange items. `accept` lets one of them choose.

```ts
sortable('#todo', { group: 'board' })
sortable('#doing', { group: 'board', accept: (item) => !item.matches('.blocked') })
```

### From a palette

A `draggable` can be dropped into lists as well. It stays where it is, and the list gets a copy:

```ts
import { draggable } from 'pointrix/drag'
import { lists } from 'pointrix/lists'
import { sortable } from 'pointrix/sortable'

draggable('.tool', { into: lists('canvas'), data: { type: 'button' } })
sortable('#canvas', { group: 'canvas', onAdd: ({ item, data }) => item.classList.add((data as Tool).type) })
```

## Grids and swapping

With `swap` two items trade places, and the rest stays.

```ts
sortable('#puzzle', { axis: 'xy', swap: true })
```

<!-- demo: puzzle -->

## Thousands of items

Lists that keep only the rows in view in the page have [a sortable of their own](virtual.md).

## With a framework

Set `updateDOM: false` when state renders the list. pointrix animates and reports the new order, and your framework moves the elements. See [frameworks](frameworks.md).

## Smaller

`pointrix/sortable-core` is the same without auto-scroll, for lists that always fit on the screen. It saves 1.2 KB. Pass `autoScroll()` in `modifiers` where one list needs it after all.

## On a phone

Without a `handle`, a finger scrolls the page and sorts after a short hold. With a handle it sorts at once.
