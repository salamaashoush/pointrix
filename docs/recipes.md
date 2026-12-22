---
title: Building blocks
description: Sheets, dials, mazes, split panes and more, each in a few lines.
---

# Building blocks

Each of these is one or two imports. They work with a mouse, a finger, a pen and the keyboard, and you only ship what you use.

## A sheet that rests in a few places

`stops` lets go of an element at one of a few positions. A flick goes to the next one, and with the keyboard one arrow is enough.

<!-- demo: sheet -->

```ts
import { draggable } from 'pointrix/drag'
import { stops } from 'pointrix/modifiers'

draggable('.sheet', {
  axis: 'y',
  handle: '.pull',
  modifiers: [stops({ y: [0, 150, 250], onStop: ({ y }) => setOpen(y < 2) })],
})
```

The same makes drawers, switches and carousels.

## A slider on any line

`along` keeps an element on an SVG shape, on path data, or on a function of your own. It follows the line, and does not jump where that comes close to itself.

<!-- demo: curve -->

```ts
import { along } from 'pointrix/modifiers'

const bead = document.querySelector<HTMLElement>('.bead')

draggable(bead, {
  modifiers: [
    along({
      path: document.querySelector('path'),
      onProgress: (p) => (bead.ariaValueNow = String(Math.round(p * 100))),
    }),
  ],
})
```

With `role="slider"`, `aria-valuemin` and `aria-valuemax` on the bead, screen readers read out the value.

## Walls

`solid` stops an element at others. It slides along them, and is not pulled through however fast the pointer is.

<!-- demo: maze -->

```ts
import { solid } from 'pointrix/modifiers'

draggable('.marble', {
  bounds: 'parent',
  modifiers: [solid({ obstacles: () => document.querySelectorAll('.wall'), gap: 2 })],
})
```

## On a spring

`spring` lets an element trail behind the pointer. For people who ask for less motion, and with keys, it moves directly.

<!-- demo: trail -->

```ts
import { spring } from 'pointrix/modifiers'

draggable('.card', { modifiers: [spring({ stiffness: 220, damping: 11 })] })
```

## A dial

A `rotatable` with a smallest and a largest angle:

<!-- demo: dial -->

```ts
import { rotatable } from 'pointrix/rotate'

const dial = document.querySelector<HTMLElement>('.dial')

rotatable(dial, {
  handle: dial,
  min: -135,
  max: 135,
  snap: 27,
  keyboard: { step: 27 },
  onRotateMove: ({ angle }) => setVolume((angle + 135) / 27),
})
```

## Two panes

A `resizable` with one handle:

<!-- demo: panes -->

```ts
import { resizable } from 'pointrix/resize'

resizable('.list', {
  edges: { right: '.divider' },
  minWidth: 120,
  maxWidth: 420,
})
```

## Keys as in a design tool

`when` runs a modifier only while a test holds. A key counts as soon as it is pressed, also when the pointer rests.

```ts
import { guides, straight, when } from 'pointrix/modifiers'

draggable('.shape', {
  modifiers: [
    when((e) => e.shiftKey, straight()), // Shift keeps to one direction
    when((e) => !e.ctrlKey && !e.metaKey, guides({ targets: others, onChange: draw })), // Ctrl or Cmd turns snapping off
  ],
})
```

For resizing, see [proportions and the pivot](resizable.md#like-in-a-design-tool).

## A game controller

One call makes every draggable, list and drop zone of the page work with a controller. The cross or the stick moves the focus, a button picks up, the stick moves, and the button drops.

```ts
import { gamepad } from 'pointrix/gamepad'

const stop = gamepad({ speed: 700 })
```

| Option         | Type         | Default  | Description                                         |
| -------------- | ------------ | -------- | --------------------------------------------------- |
| `speed`        | `number`     | `700`    | Pixels a second with the stick all the way out      |
| `deadzone`     | `number`     | `0.2`    | How far the stick has to move to count, from 0 to 1 |
| `grabButton`   | `number`     | `0`      | Picks up and drops. 0 is the lower button.          |
| `cancelButton` | `number`     | `1`      | Puts back. 1 is the button on the right.            |
| `within`       | `ParentNode` | the page | Where the focus can go while nothing is held        |

It asks for the state of the controller only while one is connected.

## More

- [Several elements as one](group.md), with a frame that resizes and turns them
- [Lists of thousands of rows](virtual.md)
- [Files from the desktop](native.md)
- [All modifiers](modifiers.md), and how to write your own
