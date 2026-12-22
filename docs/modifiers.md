---
title: Modifiers
description: Small steps that change where an element goes: snap, restrict, scroll.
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

### `guides({ targets, along?, gaps?, range?, onChange? })`

Align edges and centres with those of other elements, while dragging or resizing, and report the lines to draw. `gaps` also finds equal distances. See [alignment lines](selectable.md#alignment-lines).

### `together(others)`

Move others along, such as everything else that is selected. Put it last. See [moving together](selectable.md#move-them-together).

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

The context has `position`, `startPosition`, `velocity`, `delta`, `pointer` and `element`, and for a resize `size`, `startSize` and `edges`.
