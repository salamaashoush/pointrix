---
title: Canvas and WebGL
description: Drag what is only drawn, with your own coordinates and your own renderer.
---

# Canvas and WebGL

What is drawn on a canvas has no elements to drag. `canvasDrag` asks you what is under the pointer, does the rest, and tells you where it goes.

```ts
import { canvasDrag } from 'pointrix/canvas'

canvasDrag('canvas', {
  pick: ({ x, y }) => circles.findLast((c) => Math.hypot(c.x - x, c.y - y) < c.radius),
  render: ({ x, y }, circle) => {
    Object.assign(circle, { x, y })
    draw()
  },
  momentum: true,
})
```

<!-- demo: canvas -->

Any object with `x` and `y` can be dragged. When `pick` finds nothing, the pointer is left to whatever else is there, such as a `viewport` that pans.

## Options

| Option                                  | Type                               | Description                                                           |
| --------------------------------------- | ---------------------------------- | --------------------------------------------------------------------- |
| `pick`                                  | `(point, event) => object \| null` | What is at a point of your coordinates                                |
| `render`                                | `(position, object) => void`       | Put it there and draw. Momentum comes through here too.               |
| `camera`                                | `() => { a, b, c, d, e, f }`       | From your coordinates to pixels of the canvas. A `DOMMatrix` will do. |
| `bounds`                                | `{left?, top?, right?, bottom?}`   | Where a position has to stay                                          |
| `axis`, `grid`, `momentum`, `modifiers` |                                    | As for a [draggable](draggable.md), in your coordinates               |

`onDragStart`, `onDragMove`, `onDragEnd` and `onDragSettle` are those of a draggable, and their event also has the `object`.

## A camera

`camera` is a plain matrix, so scaling, panning and turning all work. A `viewport` without `content` moves nothing by itself, and has one:

```ts
const view = viewport(canvas, { pan: 'drag', onChange: draw })

canvasDrag(canvas, {
  camera: () => view.matrix,
  pick,
  render,
})
```

A board seen from above at an angle is a matrix as well, as long as there is no perspective. [The WebGL example](https://salamaashoush.github.io/pointrix/examples/webgl/) drags blocks along a floor that way.

With perspective a pixel is worth more in the distance, and no matrix says that. Take the lowest layer, `pointrix(canvas, { onStart, onMove, onEnd })`, cast your ray on each move, and place the thing where it hits.

## Keys and screen readers

A canvas has nothing that can take focus. Put a button into it for each thing. It does not show, but it can be reached:

```ts
button.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' && drag.grab(thing)) {
    drag.moveBy(10, 0)
    drag.release()
  }
})
```

## Methods

`drag.toObjects(clientX, clientY)` gives the point in your coordinates, `drag.object` is what is dragged, or was last. Then there are [the methods every instance has](instances.md).
