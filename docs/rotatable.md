---
title: Rotatable
description: Turn elements by a handle, around a pivot that can be moved, with snapping and arrow keys.
---

# Rotatable

```ts
import { rotatable } from 'pointrix/rotate'

rotatable('#card', { handle: '.knob', snap: 15 })
```

<!-- demo: rotate -->

The angle is written into `transform`, after the position. So it goes together with a `draggable` and a `resizable` on the same element: it turns where it was dragged to, and resizes along its turned sides.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option        | Type                                    | Default    | Description                                                                                         |
| ------------- | --------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------- |
| `handle`      | `string \| HTMLElement`                 |            | What turns it. Without one, all of the element does.                                                |
| `snap`        | `number \| (event) => number`           |            | Stop at multiples of this many degrees. A function can decide by the event.                         |
| `min` / `max` | `number`                                |            | The smallest and the largest angle, as for a dial                                                   |
| `pivot`       | `{x, y}`                                | the centre | What it turns around, as shares of its size. `{ x: 0, y: 1 }` is the bottom left corner.            |
| `pivotHandle` | `string \| HTMLElement`                 |            | What moves the pivot                                                                                |
| `pivotSnap`   | `number`                                | `8`        | How near, in pixels, the pivot jumps to corners, sides and the centre. 0 turns it off.              |
| `keyboard`    | `boolean \| {step?, largeStep?, keys?}` | `true`     | Arrows on the focused handle turn it, by 5 degrees, or 45 with Shift. The pivot moves by 5% or 25%. |
| `aria`        | `boolean`                               | `true`     | Make the handle focusable and name its role                                                         |
| `render`      | `(angle, element, pivot) => void`       |            | Show the angle yourself. The element is then not touched.                                           |

To snap only while Shift is held:

```ts
rotatable('#card', {
  handle: '.knob',
  snap: (e) => (e.shiftKey ? 15 : undefined),
})
```

## Callbacks

`onRotateStart`, `onRotateMove` and `onRotateEnd` get an event with `angle` and `deltaAngle` in degrees, clockwise, and the `pivot`. `onPivotMove` and `onPivotEnd` get the same while the pivot is moved. Turning on past a full circle goes on counting.

## Methods

```ts
const card = rotatable('#card')

card.setAngle(90)
card.getAngle() // 90
```

And [the methods every instance has](instances.md).

## The pivot

It turns around its `transform-origin`, which is the centre unless a style changes it. Give it a handle, and people can move it, also to a place outside the element:

```ts
const card = rotatable('#card', { handle: '.knob', pivotHandle: '.pivot' })
```

```html
<div id="card">
  <span class="knob" aria-label="Turn"></span>
  <span class="pivot" aria-label="Pivot"></span>
</div>
```

```css
.pivot {
  position: absolute;
  width: 20px;
  height: 20px;
  margin: -10px;
}
```

The handle is kept where the pivot is with `left` and `top`. Near a corner, the middle of a side or the centre it jumps there. The element itself does not move.

```ts
card.setPivot(0, 1) // the bottom left corner
card.getPivot() // { x: 0, y: 1 }
```

Moving the pivot of a turned element changes its position, as that is measured without the turn. To put an element back later, keep its position, angle and pivot, and give the pivot as an option.

With [`fromPivot`](resizable.md) an element also resizes around its pivot.

With `render`, `onPivotMove` and the third argument of `render` tell where the pivot is, and the rest is up to you.
