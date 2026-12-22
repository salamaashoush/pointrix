---
title: Groups
description: Move, resize and turn several elements as one, by a frame around them.
---

# Groups

```ts
import { group } from 'pointrix/group'
import { selectable } from 'pointrix/select'

const selection = selectable('#stage', {
  items: '.shape',
  ignoreFrom: '.frame',
  onSelect: () => frame.refresh(),
})
const frame = group('.frame', {
  items: () => selection.selected,
  resize: { edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' } },
  rotate: { handle: '.knob' },
})
```

<!-- demo: group -->

The frame is an element of your own, with the handles in it. It is put around the items, and hidden when there are none. What is done to it is done to them. Around a single item it lies at the angle of that one.

```html
<div id="stage">
  <div class="shape"></div>
  <div class="shape"></div>
  <div class="frame">
    <span class="top left" aria-label="Top left"></span>
    <span class="bottom right" aria-label="Bottom right"></span>
    <span class="knob" aria-label="Turn"></span>
  </div>
</div>
```

The items and the frame have to be `position: absolute`, in the same element.

Items that are turned cannot lean, so when the group is stretched, each of their sides grows by how much it lies in that direction. That is what design tools do too.

## Options

| Option         | Type                          | Default | Description                                                                                                  |
| -------------- | ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `items`        | `() => Iterable<HTMLElement>` |         | What belongs to it. Asked at `refresh()`.                                                                    |
| `drag`         | `boolean \| DragOptions`      | `true`  | Moving by the frame, with [the options of a draggable](draggable.md)                                         |
| `resize`       | `boolean \| ResizeOptions`    | `true`  | With [the options of a resizable](resizable.md), such as `aspectRatio` and `fromPivot`                       |
| `rotate`       | `RotateOptions`               |         | With [the options of a rotatable](rotatable.md). Needs a `handle`.                                           |
| `scene`        | `Scene`                       |         | Where the items are, when they are [drawn and not elements](canvas.md#a-scene)                               |
| `render`       | `(item) => void`              |         | Show an item yourself, from `x`, `y`, `width`, `height` and `angle`                                          |
| `onGroupStart` | `(event) => void`             |         | Each gets the `kind`, `'move'`, `'resize'` or `'rotate'`, and `items`, each an `item` with its box and angle |
| `onGroupMove`  | `(event) => void`             |         |                                                                                                              |
| `onGroupEnd`   | `(event) => void`             |         | The place to save them                                                                                       |

Call `refresh()` when others are chosen, or when something else has moved them.

## Line up and spread out

`arrange` moves the items of a group so that they line up, or so that the gaps between them are equal:

```ts
import { align, distribute } from 'pointrix/arrange'

frame.arrange(align('left')) // or center, right, top, middle, bottom
frame.arrange(align('middle', page)) // with a box of your own, such as a page
frame.arrange(distribute('x')) // the first and the last stay
frame.arrange(distribute('y', { gap: 16 })) // only the first does
```

Things that are turned count by the box around them. `onGroupEnd` tells of it with the `kind` `'arrange'`, so undo works as for everything else.

`align` and `distribute` are only numbers. Without a group, give them boxes, and they say how far each has to move:

```ts
const moves = align('left')([
  { x: 40, y: 0, width: 100, height: 50 },
  { x: 90, y: 80, width: 60, height: 50 },
]) // [{ x: 0, y: 0 }, { x: -50, y: 0 }]
```

## Drawn things

With `scene`, the items are objects that are drawn on a canvas or with WebGL. See [a scene](canvas.md#a-scene).

## Dragging the items themselves

A frame lies over its items. To let people press them, give it `pointer-events: none` and its handles `pointer-events: auto`, turn `drag` off, and move the items [together](selectable.md#move-them-together), with `onDragMove: () => frame.refresh()`.

Positions are read once at the start, so a move costs no layout.
