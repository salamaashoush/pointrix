---
title: Getting started
description: Install pointrix and make the first element move.
---

# Getting started

pointrix makes elements drag, resize, sort, drop and pinch. It has no dependencies, works with a mouse, a finger, a pen and a keyboard, and has bindings for [five frameworks](frameworks.md).

## Install

```bash
npm install pointrix
```

It ships as ESM and CommonJS, with types.

## Make something move

```ts
import { draggable } from 'pointrix/drag'

const card = draggable('#card', {
  bounds: 'parent',
  onDragEnd: (e) => console.log(e.x, e.y),
})

card.destroy()
```

<!-- demo: drag -->

Every function takes an element or a selector, then options, and returns an instance. Instances share [the same methods](instances.md), such as `cancel()`, `updateOptions()` and `destroy()`.

## Pick what you need

| Import                                                                  | What it does                                         |
| ----------------------------------------------------------------------- | ---------------------------------------------------- |
| [`pointrix/drag`](draggable.md)                                         | Move an element, with bounds, grids and momentum     |
| [`pointrix/dropzone`](dropzone.md)                                      | Drop it somewhere that knows what it got             |
| [`pointrix/sortable`](sortable.md)                                      | Reorder lists and grids, and move items between them |
| [`pointrix/lists`](sortable.md#from-a-palette)                          | Drop draggables into lists                           |
| [`pointrix/virtual`](virtual.md)                                        | Sort lists of thousands of rows                      |
| [`pointrix/native`](native.md)                                          | Take files, and drag to other windows                |
| [`pointrix/resize`](resizable.md)                                       | Resize from any side, at any angle                   |
| [`pointrix/gesture`](gesturable.md)                                     | Pinch and turn with two fingers or a trackpad        |
| [`pointrix/rotate`](rotatable.md)                                       | Turn an element by a handle                          |
| [`pointrix/select`](selectable.md)                                      | Choose several things with a box                     |
| [`pointrix/group`](group.md)                                            | Move, resize and turn several as one                 |
| [`pointrix/arrange`](group.md#line-up-and-spread-out)                   | Line things up and spread them out                   |
| [`pointrix/viewport`](viewport.md)                                      | Pan and zoom                                         |
| [`pointrix/canvas`](canvas.md)                                          | Drag what is drawn on a canvas or with WebGL         |
| [`pointrix/overlay`](overlay.md)                                        | Drag a copy that nothing clips                       |
| [`pointrix/modifiers`](modifiers.md)                                    | Snap, restrict, scroll and more, each on its own     |
| [`pointrix/gamepad`](recipes.md#a-game-controller)                      | Use all of it with a game controller                 |
| [`pointrix/react`, `/vue`, `/svelte`, `/solid`, `/barq`](frameworks.md) | The same, at home in your framework                  |

You can also import everything from `pointrix`. Bundlers leave out what you do not use, so it costs the same.

## Several things on one element

`interactable` puts dragging, resizing and gestures on one element. An edge resizes, the rest drags, and a second finger pinches.

```ts
import { interactable } from 'pointrix'

const widget = interactable('#widget', {
  drag: { momentum: true },
  resize: { edges: { right: true, bottom: true }, minWidth: 120 },
  gesture: true,
})

widget.drag?.setPosition(40, 0)
widget.destroy()
```

`true` means the defaults. A part you leave out is not there, and `widget.update()` adds or removes parts later.

`interactAll('.card', options)` does this for every element that matches, those added later included.

## Options every interaction has

| Option           | Type                                | Default  | Description                                                                                                                                                                            |
| ---------------- | ----------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `threshold`      | `number \| {mouse?, touch?, pen?}`  | `3`      | Pixels of movement before the interaction starts                                                                                                                                       |
| `preventScroll`  | `boolean`                           | `true`   | `preventDefault()` on pointermove to block touch scroll.                                                                                                                               |
| `holdDelay`      | `number \| {mouse?, touch?, pen?}`  | `0`      | Hold this long (ms) to start. Moving earlier gives the gesture back to the browser. With `touchAction: 'pan-y'` and `{ touch: 250 }` a finger still scrolls and a mouse drags at once. |
| `holdDuration`   | `number`                            | `600`    | Time in ms before `onHold` fires (pointer stationary, no interaction yet)                                                                                                              |
| `holdRepeat`     | `number`                            | `0`      | Call `onHold` again every so many ms while the pointer stays                                                                                                                           |
| `doubleTapDelay` | `number`                            | `300`    | Max ms between taps to register a double-tap                                                                                                                                           |
| `mouseButtons`   | `number`                            | main     | Bitmask: `1` = left, `2` = right, `4` = middle, `0` = any. Only the main button by default.                                                                                            |
| `preventClick`   | `boolean`                           | `true`   | Swallow the click after a drag, so links and buttons do not activate                                                                                                                   |
| `signal`         | `AbortSignal`                       |          | Destroy the instance when the signal aborts                                                                                                                                            |
| `allowFrom`      | `string`                            |          | CSS selector: only start when the pointer target matches                                                                                                                               |
| `ignoreFrom`     | `string`                            |          | CSS selector: never start when the pointer target matches                                                                                                                              |
| `touchAction`    | `string`                            | `'none'` | CSS `touch-action` applied to the element                                                                                                                                              |
| `styleCursor`    | `boolean`                           | `true`   | Whether to set cursor styles automatically                                                                                                                                             |
| `rectChecker`    | `(el) => DOMRect`                   |          | Custom geometry resolver (see [Custom geometry](instances.md#custom-geometry))                                                                                                         |
| `origin`         | `HTMLElement \| 'parent' \| {x, y}` |          | Translate pointer coords relative to this element/offset                                                                                                                               |
| `onStart`        | `(event) => void`                   |          | Interaction started                                                                                                                                                                    |
| `onMove`         | `(event) => void`                   |          | Pointer moved during an active interaction                                                                                                                                             |
| `onEnd`          | `(event) => void`                   |          | Interaction ended                                                                                                                                                                      |
| `onCancel`       | `(event) => void`                   |          | Interaction was cancelled: Escape, `.cancel()`, `enabled = false`, or the browser took the pointer. `onEnd` follows with `event.cancelled` set.                                        |
| `onTap`          | `(event) => void`                   |          | Pointer released without exceeding threshold                                                                                                                                           |
| `onDoubleTap`    | `(event) => void`                   |          | Two taps within `doubleTapDelay` ms on the same target                                                                                                                                 |
| `onHold`         | `(event) => void`                   |          | Pointer held stationary for `holdDuration` ms without starting an interaction                                                                                                          |

## Events

Every callback gets one event. Besides what each interaction adds, it has:

| Property                                   | Description                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| `target`                                   | The element                                                                  |
| `pointers`                                 | One entry for each finger, with `start`, `current`, `total` and `velocity`   |
| `originalEvent`                            | The latest real pointer event                                                |
| `shiftKey`, `altKey`, `ctrlKey`, `metaKey` | Whether the key is held. Pressing one updates a running interaction at once. |
| `input`                                    | `'pointer'`, or `'keyboard'` when keys or your own code drive it             |
| `cancelled`                                | True on the last event of an interaction that was called off                 |

Events are reused from frame to frame, so that dragging makes no garbage. Copy what you want to keep.
