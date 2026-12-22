---
title: Canvas and WebGL
description: Drag, select, resize, turn and align what is only drawn, with your own renderer.
---

# Canvas and WebGL

What is drawn has no elements. The browser cannot say what is under the pointer, and there is no style to move it with. So you tell the library three things: what there is, where it is, and how to draw. It never draws anything itself.

## A scene

```ts
import { scene } from 'pointrix/canvas'

const drawing = scene('canvas', {
  objects: () => shapes, // the last is on top
  draw: () => paint(shapes),
})
```

Objects with `x`, `y`, `width`, `height` and maybe `angle` need no more than that. Everything that works with elements takes the scene in their place:

<!-- demo: drawing -->

```ts
import { canvasDrag, scene } from 'pointrix/canvas'
import { group } from 'pointrix/group'
import { guides, together } from 'pointrix/modifiers'
import { selectable } from 'pointrix/select'

const selection = selectable('#stage', {
  items: drawing,
  ignoreFrom: '.frame',
  onSelect: () => frame.refresh(),
})

canvasDrag(drawing, {
  label: (shape) => shape.name,
  modifiers: [
    guides({ targets: () => others().map((s) => drawing.rect(s)), onChange: drawLines }),
    together(() => selection.selected.map((s) => drawing.mover(s))),
  ],
  onDragMove: () => frame.refresh(),
})

const frame = group('.frame', {
  scene: drawing,
  items: () => selection.selected,
  drag: false,
  resize: { edges: { right: '.corner', bottom: '.corner' } },
  rotate: { handle: '.knob' },
})
```

The frame with its handles is an element that lies over the canvas. So handles are styled with CSS, take the focus and are read out, and only the shapes are drawn. Give the frame `pointer-events: none` and its handles `pointer-events: auto`, or it would catch the presses that are meant for the canvas.

| Option    | Type                         | Default                     | Description                                                                  |
| --------- | ---------------------------- | --------------------------- | ---------------------------------------------------------------------------- |
| `objects` | `() => Iterable<T>`          |                             | Everything that can be touched, in drawing order                             |
| `draw`    | `() => void`                 |                             | Draw all of it. Called at most once a frame, in the one in which it changed. |
| `box`     | `(object) => Box`            | its own `x`, `y`, ...       | Where one is: `{ x, y, width, height, angle? }`                              |
| `hit`     | `(object, point) => boolean` | inside its box              | Whether a point is on it                                                     |
| `place`   | `(object, box) => void`      | written into the object     | Take over a new place                                                        |
| `camera`  | `() => { a, b, c, d, e, f }` | your coordinates are pixels | From your coordinates to pixels of the canvas. A `DOMMatrix` will do.        |

`drawing.at(clientX, clientY)` is what is at a point of the window, `toScene(clientX, clientY)` that point in your coordinates, and `rect(object)` where one is on the screen. After a change of your own call `redraw()`.

## Only dragging

For a few things without a size, `canvasDrag` does without a scene:

```ts
import { canvasDrag, nextPaint } from 'pointrix/canvas'

canvasDrag('canvas', {
  pick: ({ x, y }) => circles.findLast((c) => Math.hypot(c.x - x, c.y - y) < c.radius),
  place: ({ x, y }, circle) => {
    Object.assign(circle, { x, y })
    nextPaint(draw)
  },
  momentum: true,
})
```

<!-- demo: canvas -->

`nextPaint` draws once at the end of the frame in which things move. A `requestAnimationFrame` of your own would come one frame later, and what is dragged would trail behind the pointer.

When `pick` finds nothing, the pointer is left to whatever else is there, such as a `viewport` that pans.

| Option                                  | Type                               | Description                                                                         |
| --------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| `pick`                                  | `(point, event) => object \| null` | What is at a point of your coordinates. Not with a scene.                           |
| `place`                                 | `(position, object) => void`       | Its new position, to write down. Momentum comes through here too. Not with a scene. |
| `camera`                                | `() => { a, b, c, d, e, f }`       | As above. Not with a scene.                                                         |
| `label`                                 | `(object) => string`               | What an object is called, for keys and screen readers. Only with a scene.           |
| `onFocus`                               | `(object \| null) => void`         | An object got the focus, or it has left                                             |
| `bounds`                                | `{left?, top?, right?, bottom?}`   | Where a position has to stay                                                        |
| `axis`, `grid`, `momentum`, `modifiers` |                                    | As for a [draggable](draggable.md), in your coordinates                             |

`onDragStart`, `onDragMove`, `onDragEnd` and `onDragSettle` are those of a draggable, and their event also has the `object`.

## A camera

`camera` is a plain matrix, so scaling, panning and turning all work. A `viewport` has one. Without `content` it moves nothing by itself:

```ts
const view = viewport(canvas, { pan: 'drag', onChange: () => drawing.redraw() })
const drawing = scene(canvas, { objects: () => shapes, camera: () => view.matrix, draw })
```

For a frame over a view that moves, give the viewport the element that holds the frame as its `content`. It then has the coordinates of the drawing.

A board seen from above at an angle is a matrix as well, as long as there is no perspective. [The WebGL example](https://salamaashoush.github.io/pointrix/examples/webgl/) drags blocks along a floor that way.

With perspective a pixel is worth more in the distance, and no matrix says that. Take the lowest layer, `pointrix(canvas, { onStart, onMove, onEnd })`, cast your ray on each move, and place the thing where it hits.

## Keys and screen readers

With `label`, each object gets a button inside the canvas. It does not show, but it takes the focus and is read out. Arrow keys move the object, by 10 or one cell of the `grid`, and by 50 with Shift. Draw something around the one that `onFocus` tells of.

Without a scene, make those buttons yourself, and use `grab`:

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
