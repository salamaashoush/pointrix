---
title: Instances
description: Methods every instance has, watching the whole page, and custom geometry.
---

# Instances

Every function returns an instance. These work on all of them, except that drop zones and viewports only have `enabled`, `updateOptions` and `destroy`.

| Member                                | What it does                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `destroy()`                           | Take away every listener, style and attribute that was added                                 |
| `updateOptions(partial)`              | Change options in place                                                                      |
| `cancel(revert?)`                     | Call the current interaction off, without a drop. `cancel(true)` also puts the element back. |
| `enabled`                             | Set it to false to switch the instance off. A running interaction is cancelled.              |
| `interacting`                         | Whether something is going on                                                                |
| `startFromEvent(event)`               | Start from a pointer event that landed elsewhere                                             |
| `grab()`, `moveBy(x, y)`, `release()` | Drive it without a pointer                                                                   |
| `reflow()`                            | Run the modifiers again where the element is                                                 |

You can also pass a `signal`, and the instance is destroyed when it aborts.

## Change options

```ts
const card = draggable('#card', { axis: 'x' })

card.updateOptions({ axis: 'y' })
```

This is safe during a drag. `axis`, `grid` and `modifiers` count from the next move, and `bounds` from the next drag. A `sortable` takes new callbacks at once and keeps the rest for the end of the running sort.

## Start from somewhere else

A toolbar button can start the drag of a window:

```ts
button.addEventListener('pointerdown', (e) => win.startFromEvent(e))
```

## Drive it yourself

`grab` picks the element up at its centre. Zones, modifiers and callbacks all work as with a pointer, so a gamepad, a voice command or a test can do what a hand does.

```ts
if (card.grab()) {
  card.moveBy(120, 0)
  card.release()
}
```

`grab` returns false when the instance is disabled or busy.

## Watch the whole page

`monitor` hears of every interaction, whoever started it. It returns what stops it.

```ts
import { monitor } from 'pointrix'

const stop = monitor({
  onStart: (event, instance) => document.body.classList.add('busy'),
  onEnd: (event, instance) => document.body.classList.remove('busy'),
  onOver: (zone, draggable) => console.log(zone?.id),
})
```

`setMaxInteractions(1)` lets only one thing move at a time on the whole page, and `getActiveInteractionCount()` tells how many do.

## Custom geometry

Two options take the library off the page's own coordinates. All interactions, zones and lists have the first.

- `rectChecker(element)` returns a `DOMRect`, and replaces `getBoundingClientRect()` wherever something is measured. For canvases, for maps, and for tests in an environment without layout.
- `origin` is an element, `'parent'` or a point. Pointer positions in events then count from there, instead of from the corner of the window.

```ts
draggable(shape, {
  origin: canvas,
  onDragMove: ({ pointers }) => showCoordinates(pointers[0].current),
})
```
