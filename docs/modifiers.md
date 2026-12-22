---
title: Modifiers
description: Small steps that change where an element goes: snap, align, follow a line, stop at walls.
---

# Modifiers

Modifiers run on every move, in order. Each one sees what the one before it did.

```ts
import { draggable } from 'pointrix/drag'
import { restrict, snapGrid } from 'pointrix/modifiers'

draggable('#card', {
  modifiers: [snapGrid({ x: 20, y: 20 }), restrict({ bounds: 'parent' })],
})
```

<!-- demo: drag -->

`draggable`, `resizable` and `sortable` take them. Make new ones for each element, because some keep state while it moves.

Draggable has the common cases built in: `bounds`, `grid`, `axis` and `momentum` need no modifier.

## The list

### `restrict({ bounds, elementRect?, endOnly? })`

Clamp position within bounds. `bounds` accepts `'parent'`, `'window'`, a selector for the closest ancestor, an HTMLElement, positions as `{left?, top?, right?, bottom?}`, or a function that returns one of these and is asked on every move. `endOnly: true` clamps only on release.

### `snapGrid({ x, y, offset?, limits? })`

Snap to a regular grid cell.

When something is resized, the side that is pulled goes to the grid, and what stays in place stays. Turned things grow in steps of the grid instead. Put it before `guides`, which then win when a line is near.

### `snapTargets({ targets, range?, relativePoints?, coordinateMode? })`

Snap to arbitrary target positions with pivot support. Targets: `{x?, y?, range?}[]`, or functions `(x, y, context)` that return one. Pivot presets: `'top-left'`, `'top'`, `'top-right'`, `'left'`, `'center'`, `'right'`, `'bottom-left'`, `'bottom'`, `'bottom-right'`, or `{x, y}` in 0-1 ratios.

The modifier instance exposes `snappedTarget`, `snappedIndex`, `isSnapped`.

### `magneticSnap({ targets, distance?, strength?, onSnap?, onUnsnap? })`

Attract toward named targets with distance-based pull. Targets: `{id, x, y, width?, height?, strength?}[]`.

Methods: `updateTargets(targets)`, `addTarget(target)`, `removeTarget(id)`, `getCurrentTarget()`, `isSnapped()`.

### `inertia({ resistance?, minSpeed?, endSpeed?, smoothEnd?, smoothEndDuration? })`

Continue movement after release using exponential decay. `resistance` is the decay constant, `endSpeed` is the minimum lift-off speed to engage.

### `autoScroll({ container?, speed?, margin?, acceleration? })`

Scroll a container when the pointer approaches its edges. By default it scrolls whatever is under the pointer, the scrollable ancestors of the element, and the page.

### `rubberband({ bounds, resistance?, maxOvershoot? })`

Allow dragging past bounds with elastic resistance, snap back on release. `resistance` is 0–1 (lower = more rigid).

### `restrictSize({ min?, max? })`

Clamp the element's size during a resize.

### `restrictEdges({ outer?, inner? })`

Restrict individual edge positions during resize. `outer` caps outward travel; `inner` prevents edges crossing past the center. Both take what `bounds` of `restrict` takes, except functions.

### `snapSize({ width?, height?, offset? })`

Snap the element's width / height to a grid during resize.

### `snapEdges({ targets, range? })`

Snap individual edges to target positions during resize. Targets: `{left?, top?, right?, bottom?, range?}[]`.

### `guides({ targets, along?, gaps?, centers?, box?, range?, onChange? })`

Align edges and centres with those of other elements, while dragging or resizing, and report the lines to draw. `targets` are elements, or boxes on the screen. `gaps` also finds equal distances, and `centers: false` leaves the middles out. See [alignment lines](selectable.md#alignment-li

Something turned aligns by the box around it when it is dragged, and by the corner or the side that is pulled when it is resized. For round shapes for elements give `box`, a function that returns what is seen of an element, as the corners of a turned circle are empty.
nes).

### `together(others)`

Move others along, such as everything else that is selected. Put it last. See [moving together](selectable.md#move-resize-and-turn-them).

### `along({ path, onProgress? })`

Keep the element on a line. `path` is an SVG shape on the page, whose line the centre of the element follows, or path data or a function from 0 to 1, which give positions. `onProgress` gets how far along it is, from 0 to 1. [Try it](recipes.md#a-slider-on-any-line).

`place(draggable, progress)` on what it returns puts an element there.

### `solid({ obstacles, gap?, onHit? })`

Elements that cannot be passed. They are measured at every start, as boxes that are not turned. Not for resizing. [Try it](recipes.md#walls).

### `spring({ stiffness?, damping? })`

Trail behind the pointer, by default with 180 and 16. Put limits before it, and nothing after. Not for resizing. [Try it](recipes.md#on-a-spring).

### `stops({ x?, y?, reach?, onStop? })`

Come to rest at one of a few positions. `reach` is how many seconds ahead a throw counts (default 0.2). `onStop` gets the places in the lists. [Try it](recipes.md#a-sheet-that-rests-in-a-few-places).

### `straight({ angle? })`

Move only in directions that are a multiple of `angle` degrees (default 90) from the start.

### `when(test, modifier)`

Run a modifier only while a test holds: `when((e) => !e.altKey, snapGrid({ x: 20, y: 20 }))`.

### `atEnd(modifier)`

Let the element move freely and run a modifier only on release: `atEnd(snapGrid({ x: 20, y: 20 }))`.

## Write your own

A modifier changes the context it is given. It returns nothing, so that moving makes no garbage.

```ts
import type { Modifier } from 'pointrix'

const halfSpeed: Modifier = {
  name: 'half-speed',
  modify({ position, startPosition }) {
    position.x = startPosition.x + (position.x - startPosition.x) / 2
    position.y = startPosition.y + (position.y - startPosition.y) / 2
  },
}
```

`onStart` is the place for measuring once, and `onEnd` for a last correction when it is let go. What `onEnd` changes is animated for a draggable.

The context has `position`, `startPosition`, `velocity`, `delta`, `pointer`, `element` and `event`, and for a resize `size`, `startSize`, `edges`, `anchor` for what stays in place, and `ratio`. `again()` runs all of them once more in the next frame, for something that goes on while the pointer rests.
