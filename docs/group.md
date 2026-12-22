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

| Option         | Type                          | Default | Description                                                                                       |
| -------------- | ----------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `items`        | `() => Iterable<HTMLElement>` |         | What belongs to it. Asked at `refresh()`.                                                         |
| `drag`         | `boolean \| DragOptions`      | `true`  | Moving by the frame, with [the options of a draggable](draggable.md)                              |
| `resize`       | `boolean \| ResizeOptions`    | `true`  | With [the options of a resizable](resizable.md), such as `aspectRatio` and `fromPivot`            |
| `rotate`       | `RotateOptions`               |         | With [the options of a rotatable](rotatable.md). Needs a `handle`.                                |
| `render`       | `(item) => void`              |         | Show an item yourself, from `x`, `y`, `width`, `height` and `angle`                               |
| `onGroupStart` | `(event) => void`             |         | Each gets the `kind`, `'move'`, `'resize'` or `'rotate'`, and `items` with their boxes and angles |
| `onGroupMove`  | `(event) => void`             |         |                                                                                                   |
| `onGroupEnd`   | `(event) => void`             |         | The place to save them                                                                            |

Call `refresh()` when others are chosen, or when something else has moved them.

## Dragging the items themselves

A frame lies over its items. To let people press them, give it `pointer-events: none` and its handles `pointer-events: auto`, turn `drag` off, and move the items [together](selectable.md#move-them-together), with `onDragMove: () => frame.refresh()`.

Positions are read once at the start, so a move costs no layout.
