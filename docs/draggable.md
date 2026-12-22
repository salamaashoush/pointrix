---
title: Draggable
description: Move elements, with bounds, grids, momentum and the keyboard.
---

# Draggable

```ts
import { draggable } from 'pointrix/drag'

draggable('#card', { bounds: 'parent', momentum: true })
```

<!-- demo: drag -->

The element moves with a `transform`. Its own rotation and scale stay, and it follows the pointer inside parents that are scaled, turned or scrolled. Escape puts it back.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option          | Type                                                        | Default | Description                                                                                                                                    |
| --------------- | ----------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `axis`          | `'x' \| 'y' \| 'xy' \| 'auto'`                              | `'xy'`  | Constrain movement. `'auto'` locks to whichever axis the user moves first (decided once per drag).                                             |
| `startAxis`     | `'x' \| 'y'`                                                |         | Start only when the first movement goes this way. Other movement is left to the page, or to a list around the element, as for rows that swipe. |
| `handle`        | `string \| HTMLElement`                                     |         | Only start drag when pointer is inside this element/selector                                                                                   |
| `bounds`        | `'parent' \| HTMLElement \| {left?, top?, right?, bottom?}` |         | Restrict movement within a region                                                                                                              |
| `grid`          | `{x: number, y: number}`                                    |         | Snap position to a grid                                                                                                                        |
| `momentum`      | `boolean \| {friction?, minSpeed?, minVelocity?}`           | `false` | Keep moving after release. `friction` is the share of velocity left after one second (default 0.13, close to native scrolling).                |
| `keyboard`      | `boolean \| {step?, largeStep?, keys?}`                     | `true`  | Space or Enter picks up and drops, arrows move, Shift moves further, Escape puts back. `keys` replaces the keys: `{ w: 'up', x: 'toggle' }`.   |
| `droppable`     | `boolean`                                                   | `false` | Integrate with the [Dropzone](dropzone.md) system                                                                                              |
| `into`          | `Visit`                                                     |         | Can be dropped into lists: pass `lists('name')` from [`pointrix/lists`](sortable.md#from-a-palette)                                            |
| `data`          | `unknown`                                                   |         | Anything drop zones and lists should know                                                                                                      |
| `dragClass`     | `string`                                                    |         | CSS class while it is dragged                                                                                                                  |
| `overlay`       | `Overlay`                                                   |         | Drag a [copy in the top layer](overlay.md) and leave the element                                                                               |
| `render`        | `(position, element) => void`                               |         | Show the position yourself, on a canvas or with other styles. The element is then not moved, and momentum comes through here too.              |
| `modifiers`     | `Modifier[]`                                                |         | Modifier chain applied each frame                                                                                                              |
| `cursorChecker` | `(action: 'idle' \| 'grab' \| 'grabbing') => string`        |         | Custom cursor per drag state                                                                                                                   |
| `aria`          | `boolean`                                                   | `true`  | Automatically apply ARIA attributes                                                                                                            |

## Callbacks

| Callback       | When                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------- |
| `onDragStart`  | It was picked up                                                                             |
| `onDragMove`   | It moved. At most once a frame.                                                              |
| `onDragEnd`    | It was let go. `event.cancelled` tells whether that was a drop.                              |
| `onDragSettle` | It came to rest: right after the end, or when momentum or a snap is over. Gets the position. |

```ts
interface DragEvent extends InteractionEvent {
  x: number // Position of the element
  y: number
  dx: number // Pointer delta since last frame
  dy: number
  totalX: number // Pointer delta since drag start
  totalY: number
  velocityX: number // px/s
  velocityY: number
  over: HTMLElement | null // The drop zone it is over. In onDragEnd, the one that took the drop.
}
```

## Methods

```ts
const card = draggable('#card')

card.setPosition(100, 200)
card.getPosition() // { x: 100, y: 200 }
```

And [the methods every instance has](instances.md).

## Rows that swipe

With `startAxis` a drag starts only when the first movement goes that way. Anything else is left to what is around it. So rows can swipe sideways inside a list that sorts up and down:

```ts
sortable('#list')
draggable('#row', {
  startAxis: 'x',
  axis: 'x',
  onDragEnd: ({ totalX }) => totalX > 120 && archive(),
})
```

<!-- demo: swipe -->

## Show it yourself

With `render` the element is not touched. You get every position, momentum included, and draw it on a canvas, in a chart, or with `left` and `top`.

```ts
draggable(canvas, {
  momentum: true,
  render: ({ x, y }) => drawMap(x, y),
})
```
