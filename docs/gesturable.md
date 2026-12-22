---
title: Gestures
description: Pinch and turn with two fingers or a trackpad.
---

# Gestures

```ts
import { gesturable } from 'pointrix/gesture'

gesturable('#photo', {
  trackpad: true,
  onGestureMove: (e) => zoom(e.scale, e.rotation),
})
```

<!-- demo: gesture -->

A gesture starts when the second finger lands. Until then one finger is free for a `draggable` on the same element.

`scale` and `rotation` count from the start of the gesture. Turning on past 180 degrees goes on counting.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option        | Type      | Default | Description                                           |
| ------------- | --------- | ------- | ----------------------------------------------------- |
| `minPointers` | `number`  | `2`     | Pointer count required to activate                    |
| `trackpad`    | `boolean` | `false` | Also report trackpad pinches, and Ctrl with the wheel |

With `trackpad` the pinch no longer zooms the page while the pointer is on the element. Trackpads do not report turning, except in Safari through events of its own, which pointrix does not read.

## Callbacks

`onGestureStart`, `onGestureMove` and `onGestureEnd` get this event:

```ts
interface GestureEvent extends InteractionEvent {
  scale: number // Current / start distance ratio
  rotation: number // Degrees from start angle
  distance: number // Current pointer distance (px)
  angle: number // Current angle (degrees)
  center: { x; y }
  deltaScale: number // Scale change since last frame
  deltaAngle: number // Angle change since last frame
}
```

## Swipes

`swipeOf` reads a swipe from the end of any interaction, or gives null when the pointer was too slow.

```ts
import { draggable, swipeOf } from 'pointrix'

draggable('#card', {
  onDragEnd: (e) => {
    if (swipeOf(e)?.direction === 'left') next()
  },
})
```
