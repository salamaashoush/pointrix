---
title: Drop zones
description: Places that take what is dragged, and say no to the rest.
---

# Drop zones

```ts
import { draggable } from 'pointrix/drag'
import { dropzone } from 'pointrix/dropzone'

draggable('.file', { droppable: true, data: { type: 'file' } })

dropzone('#bin', {
  accept: (element, data) => data.type === 'file',
  hoverClass: 'open',
  onDrop: (e) => e.draggable.remove(),
})
```

<!-- demo: board -->

A `draggable` takes part once it has `droppable: true`. So do the items of a `sortable` with the same option.

## Options

| Option        | Type                                          | Default     | Description                                                                                                                                                                         |
| ------------- | --------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accept`      | `string \| (el, data) => boolean`             |             | Filter which draggables can drop here                                                                                                                                               |
| `overlap`     | `'pointer' \| 'center' \| number \| function` | `'pointer'` | When a draggable is over the zone. A number is the least share of its area. A function returns a score, and more than 0 is over. See [ready-made functions](#ready-made-functions). |
| `priority`    | `number`                                      | `0`         | Which zone wins when several are hit                                                                                                                                                |
| `activeClass` | `string`                                      |             | CSS class while a compatible drag is in progress                                                                                                                                    |
| `hoverClass`  | `string`                                      |             | CSS class while a draggable is hovering                                                                                                                                             |
| `rectChecker` | `(el) => DOMRect`                             |             | Custom geometry for the zone's own rect                                                                                                                                             |
| `aria`        | `boolean`                                     | `true`      | Manage `aria-dropeffect` automatically                                                                                                                                              |

## Which zone gets it

Only one zone gets a drag. Of several that are hit, the one with the highest `priority` wins, then the innermost, then the later one in the page.

- What a scroller hides of a zone does not count.
- Zones that appear, move or go away during a drag take part as they are when the pointer reaches them.
- Zones in iframes of the same origin work too.

### Ready-made functions

An `overlap` function compares zones by a score, so give all of them the same one:

```ts
import { closestCenter, dropzone } from 'pointrix/dropzone'

for (const slot of document.querySelectorAll('.slot')) dropzone(slot, { overlap: closestCenter })
```

<!-- demo: zones -->

| Function          | Picks                                                                                       | Good for                      |
| ----------------- | ------------------------------------------------------------------------------------------- | ----------------------------- |
| `closestCenter`   | the zone whose centre is nearest to that of the element                                     | slots of one size             |
| `closestCorners`  | the zone whose corners are nearest                                                          | zones of very different sizes |
| `pointerDistance` | the zone whose centre is nearest to the pointer                                             | large elements, held anywhere |
| `pointerFirst`    | the smallest zone under the pointer, or else the one nearest to it that the element touches | a safe choice for most boards |
| `directionBiased` | the nearest zone ahead, and none that was passed                                            | rows and columns of slots     |

All but `pointerFirst` pick a zone even when none is touched. `directionBiased` does too, as long as one is ahead. Small tremors of the hand do not change the direction, and resting keeps it.

### Your own

A function gets the `pointer`, the rectangles of the `draggable` and the `zone`, both elements, and the `direction` of the drag. It returns a score. More than 0 counts as over, and the highest wins. This one only takes what comes from above:

```ts
import { dropzone, pointerFirst } from 'pointrix/dropzone'

dropzone('.basket', { overlap: (o) => (o.direction === 'down' ? pointerFirst(o) : 0) })
```

## Callbacks

| Callback       | When                                                        |
| -------------- | ----------------------------------------------------------- |
| `onActivate`   | A compatible drag started somewhere on the page             |
| `onDeactivate` | That drag ended                                             |
| `onDragEnter`  | Draggable entered this zone                                 |
| `onDragLeave`  | Draggable left this zone                                    |
| `onDragOver`   | Draggable is over this zone (fires each frame while inside) |
| `onDrop`       | Draggable was released over this zone                       |

Each gets a `DropEvent` with the zone as `target`, the `draggable`, its `data`, the `overlap`, and the `dragEvent`. For an item of a `sortable` there is no `dragEvent`.

## Say no

`event.reject()` turns a draggable away. The zone then hears nothing more until the draggable has been somewhere else. In `onDrop` it means the drop does not count.

```ts
dropzone('#team', {
  onDragEnter: (e) => team.isFull && e.reject(),
})
```
