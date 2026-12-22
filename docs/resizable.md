---
title: Resizable
description: Resize from any side, at any angle, with a mouse, a finger or arrow keys.
---

# Resizable

```ts
import { resizable } from 'pointrix/resize'

resizable('#panel', { minWidth: 200, aspectRatio: 16 / 9 })
```

<!-- demo: resize -->

The side opposite to the one you pull stays where it is, whatever limits, ratios or grids do to the size. That holds for elements that are turned or mirrored too.

## Options

It takes [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option                   | Type                                              | Default    | Description                                                                                                                                                           |
| ------------------------ | ------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edges`                  | `{top?, right?, bottom?, left?}`                  | all `true` | What can be dragged. `true` is the border itself. A selector or an element inside makes that the handle: `{ right: '.grip', bottom: '.grip' }`.                       |
| `handleSize`             | `number`                                          | `10`       | Pixel width of the resize handle area                                                                                                                                 |
| `keyboard`               | `boolean \| {step?, largeStep?, keys?}`           | `true`     | Arrows on a focused handle resize. Needs handles that are elements.                                                                                                   |
| `aria`                   | `boolean`                                         | `true`     | Make those handles focusable and name their role                                                                                                                      |
| `minWidth` / `minHeight` | `number`                                          | `50`       | Minimum dimensions                                                                                                                                                    |
| `maxWidth` / `maxHeight` | `number`                                          | `Infinity` | Maximum dimensions                                                                                                                                                    |
| `aspectRatio`            | `number \| 'preserve' \| (event) => ...`          |            | Width divided by height, or `'preserve'` for what it is at the start                                                                                                  |
| `square`                 | `boolean`                                         | `false`    | Shorthand for `aspectRatio: 1`                                                                                                                                        |
| `fromPivot`              | `boolean \| 'across' \| (event) => ...`           | `false`    | Keep the pivot in place and not the opposite side. It is the `transform-origin`, so normally the centre. `'across'` does so only in the direction that is not pulled. |
| `invert`                 | `'none' \| 'negate' \| 'reposition'`              | `'none'`   | How to handle dragging past the opposite edge. `'reposition'` flips the element naturally.                                                                            |
| `grid`                   | `{width: number, height: number}`                 |            | Snap size to a grid                                                                                                                                                   |
| `modifiers`              | `Modifier[]`                                      |            | Modifier chain                                                                                                                                                        |
| `cursorChecker`          | `(edge: string \| null) => string`                |            | Custom cursor per edge                                                                                                                                                |
| `momentum`               | `boolean \| {friction?, minSpeed?, minVelocity?}` | `false`    | Go on after a quick release. `onResizeSettle` follows when it rests.                                                                                                  |
| `render`                 | `(rect, element) => void`                         |            | Show the size yourself. The element is then not touched.                                                                                                              |

## Like in a design tool

Shift keeps the proportions, and Alt resizes from the centre:

```ts
resizable('#shape', {
  aspectRatio: (e) => e.shiftKey && 'preserve',
  fromPivot: (e) => e.altKey || 'across',
})
```

Pressing or releasing a key counts at once, also while the pointer rests. With `'across'`, pulling the right side with Shift lets the height grow up and down evenly. Without it, the top stays.

To lock one side only, leave the other out of `edges`, or give `minWidth` and `maxWidth` the same value. Modifiers such as `guides` and `snapSize` keep the ratio too.

## Handles

By default all four borders can be pulled. To use elements of your own, name them:

```ts
resizable('#panel', {
  edges: { right: '.grip', bottom: '.grip' },
})
```

```html
<div id="panel">
  <span class="grip" aria-label="Resize"></span>
</div>
```

Only such handles can take focus, so they are what makes resizing work with the keyboard. Arrows resize, and Shift goes further.

## Callbacks

| Callback         | When                                                                  |
| ---------------- | --------------------------------------------------------------------- |
| `onResizeStart`  | A side was grabbed                                                    |
| `onResizeMove`   | The size changed. At most once a frame.                               |
| `onResizeEnd`    | It was let go                                                         |
| `onResizeSettle` | The size came to rest, after momentum if there is any. Gets the size. |

```ts
interface ResizeEvent extends InteractionEvent {
  width: number
  height: number
  deltaWidth: number
  deltaHeight: number
  edges: { top: boolean; right: boolean; bottom: boolean; left: boolean }
  flipped: { x: boolean; y: boolean } // Pulled over to the other side, with `invert`
}
```

## Methods

```ts
const panel = resizable('#panel')

panel.setSize(300, 200)
panel.getSize() // { width: 300, height: 200 }
```

And [the methods every instance has](instances.md).
