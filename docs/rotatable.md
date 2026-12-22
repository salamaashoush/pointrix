---
title: Rotatable
description: Turn elements by a handle, with snapping and arrow keys.
---

# Rotatable

```ts
import { rotatable } from 'pointrix/rotate'

rotatable('#card', { handle: '.knob', snap: 15 })
```

<!-- demo: rotate -->

It turns the element with the CSS `rotate` property. The `transform` that moves it is left alone, so it goes together with a `draggable` and a `resizable` on the same element, and those follow the turned sides.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option     | Type                                    | Default | Description                                                                 |
| ---------- | --------------------------------------- | ------- | --------------------------------------------------------------------------- |
| `handle`   | `string \| HTMLElement`                 |         | What turns it. Without one, all of the element does.                        |
| `snap`     | `number \| (event) => number`           |         | Stop at multiples of this many degrees. A function can decide by the event. |
| `keyboard` | `boolean \| {step?, largeStep?, keys?}` | `true`  | Arrows on the focused handle turn it, by 5 degrees, or 45 with Shift        |
| `aria`     | `boolean`                               | `true`  | Make the handle focusable and name its role                                 |
| `render`   | `(angle, element) => void`              |         | Show the angle yourself. The element is then not touched.                   |

To snap only while Shift is held:

```ts
rotatable('#card', {
  handle: '.knob',
  snap: (e) => (e.originalEvent.shiftKey ? 15 : undefined),
})
```

## Callbacks

`onRotateStart`, `onRotateMove` and `onRotateEnd` get an event with `angle` and `deltaAngle` in degrees, clockwise. Turning on past a full circle goes on counting.

## Methods

```ts
const card = rotatable('#card')

card.setAngle(90)
card.getAngle() // 90
```

And [the methods every instance has](instances.md).

It turns around the centre, so leave `transform-origin` as it is.
