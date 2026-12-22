---
title: Selecting
description: Choose several things by clicking or with a box, and move them together.
---

# Selecting

```ts
import { selectable } from 'pointrix/select'

const selection = selectable('#stage', {
  items: '.shape',
  onSelect: (elements) => showPanel(elements),
})
```

<!-- demo: select -->

Drag over an empty place to draw a box. A click chooses one thing, Shift adds or takes away, and a click on nothing lets go of all. Escape while drawing gives back what was chosen before.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option          | Type                  | Default      | Description                                                       |
| --------------- | --------------------- | ------------ | ----------------------------------------------------------------- |
| `items`         | `string`              |              | CSS selector for what can be chosen                               |
| `selectedClass` | `string`              | `'selected'` | Class on what is chosen                                           |
| `boxClass`      | `string`              |              | Class on the box. With one it has no colours of its own.          |
| `hit`           | `'touch' \| 'inside'` | `'touch'`    | Whether the box takes what it touches, or only what is all inside |
| `onSelect`      | `(elements) => void`  |              | What is chosen changed. In the order of the page.                 |

## Methods

```ts
selection.selected // the elements
selection.select([a, b])
selection.toggle(a)
```

And [the methods every instance has](instances.md).

## Move them together

Every shape is a `draggable` of its own. The `together` modifier takes the others along. It comes last, so they follow what snapping left of the movement.

```ts
import { draggable } from 'pointrix/drag'
import { snapGrid, together } from 'pointrix/modifiers'

const drags = new Map()
for (const el of document.querySelectorAll('.shape')) {
  const others = () => selection.selected.filter((o) => o !== el).map((o) => drags.get(o))
  drags.set(el, draggable(el, { modifiers: [snapGrid({ x: 10, y: 10 }), together(others)] }))
}
```

Pressing one of several that are chosen keeps all of them, so the drag can begin. A click without a drag then leaves only that one.

## Alignment lines

`guides` aligns edges and centres with those of other elements, for `draggable` and `resizable`. It tells you the lines, and you draw them:

```ts
import { guides } from 'pointrix/modifiers'

guides({
  targets: () => document.querySelectorAll('.shape:not(.selected)'),
  onChange: (lines) => draw(lines), // { axis, at, from, to }, in pixels of the window
})
```

What it costs does not grow with the drawing: a thousand elements take 0.08 ms of script a frame.
