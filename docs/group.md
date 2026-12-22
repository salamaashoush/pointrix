---
title: Groups
description: Move, resize and turn several elements as one, by a frame around them.
---

# Groups

```ts
import { group } from 'pointrix/group'
import { guides, snapGrid } from 'pointrix/modifiers'
import { selectable } from 'pointrix/select'

const selection = selectable('#stage', { items: '.shape' })

group('.frame', {
  selection,
  drag: { modifiers: [snapGrid({ x: 20, y: 20 }), guides({ targets: () => selection.others, onChange: draw })] },
  resize: { edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' } },
  rotate: { handle: '.knob' },
})
```

<!-- demo: group -->

The frame is an element of your own, with the handles in it. It goes around whatever is chosen, and is hidden when nothing is. Around a single item it lies at the angle of that one.

**Several things are one box.** Drag any of them, and all of them go. A grid, alignment lines and limits count for the box around them, and inside it nothing shifts. The items need no `draggable` of their own.

```html
<div id="stage">
  <div class="shape"></div>
  <div class="shape"></div>
  <div class="frame" aria-label="What is chosen">
    <span class="top left" aria-label="Top left"></span>
    <span class="bottom right" aria-label="Bottom right"></span>
    <span class="knob" aria-label="Turn"></span>
  </div>
</div>
```

```css
.shape,
.frame {
  position: absolute;
}
/* What lies under the frame can still be pressed. */
.frame {
  pointer-events: none;
}
.frame span {
  pointer-events: auto;
}
```

Items that are turned cannot lean, so when the group is stretched, each of their sides grows by how much it lies in that direction. That is what design tools do too.

## Groups that stay

What is chosen is a group for a moment. For groups that last, tell the selection which one an item is in. A group is anything that you know it by, such as a number, and can be in another one:

```ts
const selection = selectable('#stage', {
  items: '.shape',
  parent: (it) => (typeof it === 'number' ? groups[it].parent : shapeOf(it).group),
})
```

| Hand or key                | Does                                                       |
| -------------------------- | ---------------------------------------------------------- |
| Click, or a box around     | chooses whole groups                                       |
| Double click, Enter        | goes into the group, where its parts are chosen one by one |
| Escape                     | goes out again, and chooses the group                      |
| Click outside of the group | goes out as far as it takes                                |
| Ctrl or Cmd with a click   | takes the item itself, however deep it is                  |

To make one, give everything in `selection.units` the same parent, and call `selection.refresh()`:

```ts
function groupUp() {
  const id = nextId()
  groups[id] = { parent: selection.scope }
  for (const unit of selection.units) setParent(unit, id)
  selection.refresh()
}
```

`units` is what is chosen, with a group in place of its items. `scope` is the group that was gone into, or null.

### Turned groups

Several things that are only chosen together have no angle, so once they are let go of, the frame lies level around them again. A group can have one. Keep it with your data, and the frame stays close around the group, and resizes it along its own sides:

```ts
group('.frame', {
  selection,
  rotate: { handle: '.knob' },
  angle: (id) => groups[id].angle,
  onGroupEnd(e) {
    saveItems(e.items)
    for (const { group, angle } of e.groups) groups[group].angle = angle
  },
})
```

`e.groups` also has the groups inside, which turn along. `frame.setAngle(45)` on what `group` returns turns all of it, as a field for the angle would.

## Options

| Option         | Type                          | Default               | Description                                                                                                               |
| -------------- | ----------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `selection`    | `Selectable`                  |                       | Goes around what is chosen there, and lets it be dragged                                                                  |
| `items`        | `() => Iterable<HTMLElement>` |                       | What belongs to it, without a selection. Asked at `refresh()`.                                                            |
| `scene`        | `Scene`                       | that of the selection | Where the items are, when they are [drawn and not elements](canvas.md#a-scene)                                            |
| `drag`         | `boolean \| DragOptions`      | `true`                | With [the options of a draggable](draggable.md)                                                                           |
| `resize`       | `boolean \| ResizeOptions`    | `true`                | With [the options of a resizable](resizable.md), such as `aspectRatio` and `fromPivot`                                    |
| `rotate`       | `RotateOptions`               |                       | With [the options of a rotatable](rotatable.md). Needs a `handle`.                                                        |
| `angle`        | `(group) => number`           |                       | How a group lies, see [turned groups](#turned-groups)                                                                     |
| `keepSize`     | `(item) => boolean`           |                       | Those that keep their size when the frame is resized, and only go along, such as text                                     |
| `minItem`      | `number`                      | `1`                   | No item gets smaller than this                                                                                            |
| `render`       | `(item) => void`              |                       | Show an item yourself, from `x`, `y`, `width`, `height` and `angle`                                                       |
| `onGroupStart` | `(event) => void`             |                       | Each gets the `kind`, `'move'`, `'resize'`, `'rotate'` or `'arrange'`, and `items`, each an `item` with its box and angle |
| `onGroupMove`  | `(event) => void`             |                       |                                                                                                                           |
| `onGroupEnd`   | `(event) => void`             |                       | The place to save them                                                                                                    |

Call `refresh()` when something else has moved the items, or when others belong to it and there is no `selection`.

With `invert: 'reposition'` in `resize`, the frame can be pulled over to its other side. The items then lie the other way round, and have `flipX` or `flipY` in the events, to show them mirrored.

Positions are read once at the start, so a move costs no layout.

## Line up and spread out

`arrange` moves the items of a group so that they line up, or so that the gaps between them are equal:

```ts
import { align, distribute } from 'pointrix/arrange'

frame.arrange(align('left')) // or center, right, top, middle, bottom
frame.arrange(align('middle', page)) // with a box of your own, such as a page
frame.arrange(distribute('x')) // the first and the last stay
frame.arrange(distribute('y', { gap: 16 })) // only the first does
```

Things that are turned count by the box around them, and a group counts as one. `onGroupEnd` tells of it with the `kind` `'arrange'`, so undo works as for everything else.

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

A frame lies over its items. To let people press them, give it `pointer-events: none` and its handles `pointer-events: auto`, turn `drag` off, and move the items [together](selectable.md#move-resize-and-turn-them), with `onDragMove: () => frame.refresh()`.

Positions are read once at the start, so a move costs no layout.
