# pointrix

Drag, drop, resize, sort and pinch for the web, with no dependencies.

- **Feels right.** Elements stay under the pointer inside scaled, rotated and scrolling parents, keep their own rotation and scale, and go back when a drag is cancelled.
- **Works without a mouse.** Every draggable and sortable can be moved with the keyboard, and says so to screen readers.
- **Small.** 7.7 KB gzipped for dragging, 11.0 KB for sortable lists and grids, 19.6 KB for everything.
- **Fast.** The least main-thread work per frame of the libraries we [measured](#benchmarks), from single drags to lists of 1,000.
- **At home in your framework.** Bindings for [React](#react), [Vue](#vue-3), [Svelte](#svelte), [Solid](#solid) and [barq](#barq).

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Core options](#core-options)
- [Draggable](#draggable)
- [Resizable](#resizable)
- [Gesturable](#gesturable)
- [Dropzone](#dropzone)
- [Sortable](#sortable)
- [Modifiers](#modifiers)
- [Custom geometry: `rectChecker` and `origin`](#custom-geometry-rectchecker-and-origin)
- [Imperative API: cancel, updateOptions, startFromEvent](#imperative-api)
- [Interactable (combined)](#interactable-combined)
- [Frameworks](#frameworks)
- [Accessibility](#accessibility)
- [Bundle sizes and tree-shaking](#bundle-sizes-and-tree-shaking)
- [Benchmarks](#benchmarks)

---

## Install

```bash
npm install pointrix
# or
pnpm add pointrix
# or
bun add pointrix
```

All entry points ship ESM (`.mjs`) and CJS (`.cjs`) with full TypeScript declarations.

## Quick start

```ts
import { draggable } from 'pointrix/drag'

const drag = draggable('#my-element', {
  bounds: 'parent',
  onDragMove: (e) => console.log(e.totalX, e.totalY),
})

// Later:
drag.destroy()
```

Every factory accepts an `HTMLElement` or a CSS selector string. Every instance has `.destroy()`, `.cancel()`, and an `.enabled` property.

---

## Core options

`PointrixOptions` is the base shape every interaction inherits (Draggable, Resizable, Gesturable).

| Option           | Type                                | Default  | Description                                                                                                                                     |
| ---------------- | ----------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `threshold`      | `number`                            | `3`      | Pixels of movement before the interaction starts                                                                                                |
| `preventScroll`  | `boolean`                           | `true`   | `preventDefault()` on pointermove to block touch scroll.                                                                                        |
| `holdDelay`      | `number`                            | `0`      | Hold this long (ms) to start. Moving earlier gives the gesture back to the browser. With `touchAction: 'pan-y'` a touch list still scrolls.     |
| `holdDuration`   | `number`                            | `600`    | Time in ms before `onHold` fires (pointer stationary, no interaction yet)                                                                       |
| `doubleTapDelay` | `number`                            | `300`    | Max ms between taps to register a double-tap                                                                                                    |
| `mouseButtons`   | `number`                            | main     | Bitmask: `1` = left, `2` = right, `4` = middle, `0` = any. Only the main button by default.                                                     |
| `preventClick`   | `boolean`                           | `true`   | Swallow the click after a drag, so links and buttons do not activate                                                                            |
| `signal`         | `AbortSignal`                       | —        | Destroy the instance when the signal aborts                                                                                                     |
| `allowFrom`      | `string`                            | —        | CSS selector — only start when the pointer target matches                                                                                       |
| `ignoreFrom`     | `string`                            | —        | CSS selector — never start when the pointer target matches                                                                                      |
| `touchAction`    | `string`                            | `'none'` | CSS `touch-action` applied to the element                                                                                                       |
| `styleCursor`    | `boolean`                           | `true`   | Whether to set cursor styles automatically                                                                                                      |
| `rectChecker`    | `(el) => DOMRect`                   | —        | Custom geometry resolver (see [Custom geometry](#custom-geometry-rectchecker-and-origin))                                                       |
| `origin`         | `HTMLElement \| 'parent' \| {x, y}` | —        | Translate pointer coords relative to this element/offset                                                                                        |
| `onStart`        | `(event) => void`                   | —        | Interaction started                                                                                                                             |
| `onMove`         | `(event) => void`                   | —        | Pointer moved during an active interaction                                                                                                      |
| `onEnd`          | `(event) => void`                   | —        | Interaction ended                                                                                                                               |
| `onCancel`       | `(event) => void`                   | —        | Interaction was cancelled: Escape, `.cancel()`, `enabled = false`, or the browser took the pointer. `onEnd` follows with `event.cancelled` set. |
| `onTap`          | `(event) => void`                   | —        | Pointer released without exceeding threshold                                                                                                    |
| `onDoubleTap`    | `(event) => void`                   | —        | Two taps within `doubleTapDelay` ms on the same target                                                                                          |
| `onHold`         | `(event) => void`                   | —        | Pointer held stationary for `holdDuration` ms without starting an interaction                                                                   |

Every instance exposes:

- `.destroy()` — remove all listeners and state.
- `.cancel(revert?)`: end the current interaction without dropping. `cancel(true)` also puts the element back, as Escape does.
- `.enabled` (get/set) — toggle responsiveness. Setting to `false` during an interaction cancels it.
- `.interacting` (get) — `true` while an interaction is active.
- `.updateOptions(partial)` — swap options without tearing down the instance.
- `.startFromEvent(pointerEvent)` — programmatically start an interaction from a captured PointerEvent.

See [Imperative API](#imperative-api) for details.

### Global configuration

```ts
import { setMaxInteractions, getActiveInteractionCount } from 'pointrix'

setMaxInteractions(2) // Cap concurrent drags/resizes/gestures across the whole page.
getActiveInteractionCount() // Current active count.
```

---

## Draggable

```ts
import { draggable } from 'pointrix/drag'
```

### Options

Extends `PointrixOptions` plus:

| Option          | Type                                                        | Default | Description                                                                                                                     |
| --------------- | ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `axis`          | `'x' \| 'y' \| 'xy' \| 'auto'`                              | `'xy'`  | Constrain movement. `'auto'` locks to whichever axis the user moves first (decided once per drag).                              |
| `handle`        | `string \| HTMLElement`                                     | —       | Only start drag when pointer is inside this element/selector                                                                    |
| `bounds`        | `'parent' \| HTMLElement \| {left?, top?, right?, bottom?}` | —       | Restrict movement within a region                                                                                               |
| `grid`          | `{x: number, y: number}`                                    | —       | Snap position to a grid                                                                                                         |
| `momentum`      | `boolean \| {friction?, minSpeed?, minVelocity?}`           | `false` | Keep moving after release. `friction` is the share of velocity left after one second (default 0.13, close to native scrolling). |
| `keyboard`      | `boolean \| {step?, largeStep?}`                            | `true`  | Space or Enter picks up and drops, arrows move, Shift moves further, Escape puts back                                           |
| `droppable`     | `boolean`                                                   | `false` | Integrate with the [Dropzone](#dropzone) system                                                                                 |
| `modifiers`     | `Modifier[]`                                                | —       | Modifier chain applied each frame                                                                                               |
| `cursorChecker` | `(action: 'idle' \| 'grab' \| 'grabbing') => string`        | —       | Custom cursor per drag state                                                                                                    |
| `aria`          | `boolean`                                                   | `true`  | Automatically apply ARIA attributes                                                                                             |

### Event type

```ts
interface DragEvent extends InteractionEvent {
  x: number // Position of the element
  y: number
  dx: number // Pointer delta since last frame
  dy: number
  totalX: number // Pointer delta since drag start
  totalY: number
  velocityX: number // px/s
  velocityY: number
}
```

### Methods

```ts
const d = draggable(el, options)
d.setPosition(100, 200) // Jump to a transform position
d.getPosition() // { x, y }
d.updateOptions({ axis: 'y' })
d.cancel()
d.destroy()
```

### Example

```ts
import { draggable } from 'pointrix/drag'
import { snapGrid, inertia } from 'pointrix/modifiers'

draggable('#card', {
  bounds: 'parent',
  axis: 'auto', // Lock to first-moved axis
  momentum: { friction: 0.2 },
  modifiers: [snapGrid({ x: 20, y: 20 }), inertia({ resistance: 8 })],
  onDragEnd: (e) => console.log('Dropped at', e.totalX, e.totalY),
})
```

---

## Resizable

```ts
import { resizable } from 'pointrix/resize'
```

### Options

Extends `PointrixOptions` plus:

| Option                   | Type                                 | Default    | Description                                                                                |
| ------------------------ | ------------------------------------ | ---------- | ------------------------------------------------------------------------------------------ |
| `edges`                  | `{top?, right?, bottom?, left?}`     | all `true` | Which edges/corners can be dragged                                                         |
| `handleSize`             | `number`                             | `10`       | Pixel width of the resize handle area                                                      |
| `minWidth` / `minHeight` | `number`                             | `50`       | Minimum dimensions                                                                         |
| `maxWidth` / `maxHeight` | `number`                             | `Infinity` | Maximum dimensions                                                                         |
| `aspectRatio`            | `number \| 'preserve'`               | —          | Lock aspect ratio (number or preserve current)                                             |
| `square`                 | `boolean`                            | `false`    | Shorthand for `aspectRatio: 1`                                                             |
| `invert`                 | `'none' \| 'negate' \| 'reposition'` | `'none'`   | How to handle dragging past the opposite edge. `'reposition'` flips the element naturally. |
| `grid`                   | `{width: number, height: number}`    | —          | Snap size to a grid                                                                        |
| `modifiers`              | `Modifier[]`                         | —          | Modifier chain                                                                             |
| `cursorChecker`          | `(edge: string \| null) => string`   | —          | Custom cursor per edge                                                                     |

### Event type

```ts
interface ResizeEvent extends InteractionEvent {
  width: number
  height: number
  deltaWidth: number
  deltaHeight: number
  edges: { top: boolean; right: boolean; bottom: boolean; left: boolean }
}
```

### Methods

```ts
const r = resizable(el, options)
r.setSize(300, 200)
r.getSize() // { width, height }
r.updateOptions({ maxWidth: 1000 })
r.cancel()
r.destroy()
```

### Example

```ts
resizable('#panel', {
  edges: { right: true, bottom: true },
  minWidth: 200,
  aspectRatio: 16 / 9,
  onResizeMove: (e) => console.log(`${e.width}×${e.height}`),
})
```

---

## Gesturable

```ts
import { gesturable } from 'pointrix/gesture'
```

Multi-touch pinch / rotate / pan recognition. Activates when the required number of pointers are down.

### Options

Extends `PointrixOptions` plus:

| Option        | Type      | Default | Description                                           |
| ------------- | --------- | ------- | ----------------------------------------------------- |
| `minPointers` | `number`  | `2`     | Pointer count required to activate                    |
| `trackpad`    | `boolean` | `false` | Also report trackpad pinches, and Ctrl with the wheel |

### Event type

```ts
interface GestureEvent extends InteractionEvent {
  scale: number // Current / start distance ratio
  rotation: number // Degrees from start angle
  distance: number // Current pointer distance (px)
  angle: number // Current angle (degrees)
  center: { x; y }
  deltaScale: number // Scale change since last frame
  deltaAngle: number // Angle change since last frame
}
```

### Example

```ts
gesturable('#canvas', {
  onGestureMove: (e) => {
    applyZoom(e.scale)
    applyRotation(e.rotation)
  },
})
```

---

## Dropzone

```ts
import { dropzone } from 'pointrix/dropzone'
```

Define drop targets that respond to `draggable` elements created with `droppable: true`.

### Options

| Option        | Type                              | Default     | Description                                             |
| ------------- | --------------------------------- | ----------- | ------------------------------------------------------- |
| `accept`      | `string \| (el) => boolean`       | —           | Filter which draggables can drop here                   |
| `overlap`     | `'pointer' \| 'center' \| number` | `'pointer'` | How overlap is computed (`number` = minimum area ratio) |
| `activeClass` | `string`                          | —           | CSS class while a compatible drag is in progress        |
| `hoverClass`  | `string`                          | —           | CSS class while a draggable is hovering                 |
| `rectChecker` | `(el) => DOMRect`                 | —           | Custom geometry for the zone's own rect                 |
| `aria`        | `boolean`                         | `true`      | Manage `aria-dropeffect` automatically                  |

### Events

| Callback       | When                                                        |
| -------------- | ----------------------------------------------------------- |
| `onActivate`   | A compatible drag started somewhere on the page             |
| `onDeactivate` | That drag ended                                             |
| `onDragEnter`  | Draggable entered this zone                                 |
| `onDragLeave`  | Draggable left this zone                                    |
| `onDragOver`   | Draggable is over this zone (fires each frame while inside) |
| `onDrop`       | Draggable was released over this zone                       |

Zones that are created, moved, disabled or removed during a drag take part as they are when the pointer reaches them. `activeClass` and `hoverClass` may name several classes, separated by spaces.

`DropEvent` contains `target` (zone element), `draggable`, `overlap` (number), and `dragEvent`.

### Example

```ts
draggable('#item', { droppable: true })

dropzone('#bin', {
  accept: '.deletable',
  hoverClass: 'drop-hover',
  onDrop: (e) => e.draggable.remove(),
})
```

---

## Sortable

```ts
import { sortable } from 'pointrix/sortable'
```

Drag-to-reorder lists with animated item displacement. Supports cross-container transfers via the `group` option.

### Options

| Option                     | Type                           | Default               | Description                                                                                                                                |
| -------------------------- | ------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `items`                    | `string`                       | direct children       | CSS selector for sortable items                                                                                                            |
| `axis`                     | `'x' \| 'y' \| 'xy'`           | `'y'`                 | Sort direction. `'xy'` is for grids and wrapping rows.                                                                                     |
| `updateDOM`                | `boolean`                      | `true`                | Move the elements on drop. Set `false` when a framework renders the list.                                                                  |
| `autoScroll`               | `boolean \| AutoScrollOptions` | `true`                | Scroll the list and the page near their edges                                                                                              |
| `keyboard`                 | `boolean`                      | `true`                | Sort with Space, arrows and Escape. Arrows across the list move to the next container of the `group`.                                      |
| `holdDelay`, `touchAction` |                                |                       | As in [core options](#core-options)                                                                                                        |
| `handle`                   | `string`                       | —                     | CSS selector for a drag handle within each item                                                                                            |
| `animationDuration`        | `number`                       | `200`                 | Transition duration in ms for shifting items. Respects `prefers-reduced-motion` automatically.                                             |
| `dragClass`                | `string`                       | `'sortable-dragging'` | CSS class on the item being dragged                                                                                                        |
| `hoverClass`               | `string`                       | `'sortable-hover'`    | CSS class on a container receiving a grouped item                                                                                          |
| `dragZIndex`               | `string`                       | `'9999'`              | z-index applied to the item being dragged. Pass `''` to skip.                                                                              |
| `group`                    | `string`                       | —                     | Group name — sortables sharing a group can exchange items                                                                                  |
| `id`                       | `(el) => string`               | —                     | Map an item element to a stable string id. When set, sort events expose `oldId`, `newId`, and an `order: string[]` for easy state binding. |
| `rectChecker`              | `(el) => DOMRect`              | —                     | Custom geometry for items and container                                                                                                    |
| `aria`                     | `boolean`                      | `true`                | Manage ARIA attributes and live announcements                                                                                              |

### Event types

```ts
interface SortEvent {
  item: HTMLElement
  oldIndex: number
  newIndex: number
  items: HTMLElement[]
  oldId?: string // when `id` option is set
  newId?: string // when `id` option is set
  order?: string[] // current order as ids (when `id` is set)
}

interface SortTransferEvent {
  item: HTMLElement
  from: Sortable
  to: Sortable
  oldIndex: number
  newIndex: number
  itemId?: string // when either side has `id` set
}
```

### Methods

```ts
const s = sortable('#list', options)
s.getOrder() // Current item elements in order
s.move(fromIndex, toIndex) // Programmatic reorder
s.refresh() // Re-scan items (after DOM changes)
s.updateOptions({ animationDuration: 0 })
s.destroy()
```

### Example — within a list

```ts
sortable('#todo-list', {
  handle: '.drag-handle',
  id: (el) => el.dataset.id!,
  onSortEnd: ({ order }) => saveOrder(order!), // order is string[]
})
```

### Example — cross-container groups (Kanban)

```ts
sortable('#backlog', { group: 'kanban', onRemove: (e) => console.log('removed', e.itemId) })
sortable('#in-progress', { group: 'kanban', onAdd: (e) => console.log('added', e.itemId) })
sortable('#done', { group: 'kanban' })
```

---

## Modifiers

```ts
import {
  restrict,
  snapGrid,
  snapTargets,
  magneticSnap,
  inertia,
  autoScroll,
  rubberband,
  restrictSize,
  restrictEdges,
  snapSize,
  snapEdges,
} from 'pointrix/modifiers'
```

Modifiers are composable transforms applied to the position each frame. Pass them as an array to the `modifiers` option of `draggable` or `resizable`.

### The modifier contract (for custom modifiers)

Modifiers **mutate the shared `ModifierContext` in place**. There is no return value — the context's `position`, `velocity`, and `size` fields carry the running state through the pipeline.

```ts
import type { Modifier, ModifierContext } from 'pointrix'

const halfSpeed: Modifier = {
  name: 'half-speed',
  modify(ctx: ModifierContext) {
    // Mutate in place — no allocation per frame.
    ctx.position.x *= 0.5
    ctx.position.y *= 0.5
  },
  // Optional: run once at interaction start to cache expensive setup.
  onStart(ctx) {
    /* … */
  },
  // Optional: fires at end — typical for snap-back / rubberband effects.
  onEnd(ctx) {
    /* … */
  },
}
```

This is a deliberate v1 design choice: the old "return a `ModifierResult`" API allocated ~2 objects per modifier per frame. In-place mutation kills the GC tax entirely.

### Built-in modifiers

#### `restrict({ bounds, elementRect?, endOnly? })`

Clamp position within bounds. `bounds` accepts `'parent'`, an HTMLElement, or `{left?, top?, right?, bottom?}`. `endOnly: true` clamps only on release.

#### `snapGrid({ x, y, offset?, limits? })`

Snap to a regular grid cell.

#### `snapTargets({ targets, range?, relativePoints?, coordinateMode? })`

Snap to arbitrary target positions with pivot support. Targets: `{x?, y?, range?}[]`. Pivot presets: `'top-left'`, `'top'`, `'top-right'`, `'left'`, `'center'`, `'right'`, `'bottom-left'`, `'bottom'`, `'bottom-right'` — or `{x, y}` in 0-1 ratios.

The modifier instance exposes `snappedTarget`, `snappedIndex`, `isSnapped`.

#### `magneticSnap({ targets, distance?, strength?, onSnap?, onUnsnap? })`

Attract toward named targets with distance-based pull. Targets: `{id, x, y, width?, height?, strength?}[]`.

Methods: `updateTargets(targets)`, `addTarget(target)`, `removeTarget(id)`, `getCurrentTarget()`, `isSnapped()`.

#### `inertia({ resistance?, minSpeed?, endSpeed?, smoothEnd?, smoothEndDuration? })`

Continue movement after release using exponential decay. `resistance` is the decay constant, `endSpeed` is the minimum lift-off speed to engage.

#### `autoScroll({ container?, speed?, margin?, acceleration? })`

Scroll a container when the pointer approaches its edges. `container` defaults to the nearest scrollable ancestor.

#### `rubberband({ bounds, resistance?, maxOvershoot? })`

Allow dragging past bounds with elastic resistance, snap back on release. `resistance` is 0–1 (lower = more rigid).

#### `restrictSize({ min?, max? })`

Clamp the element's size during a resize.

#### `restrictEdges({ outer?, inner? })`

Restrict individual edge positions during resize. `outer` caps outward travel; `inner` prevents edges crossing past the center.

#### `snapSize({ width?, height?, offset? })`

Snap the element's width / height to a grid during resize.

#### `snapEdges({ targets, range? })`

Snap individual edges to target positions during resize. Targets: `{left?, top?, right?, bottom?, range?}[]`.

### Composing

```ts
draggable('#el', {
  modifiers: [
    restrict({ bounds: 'parent' }),
    snapGrid({ x: 25, y: 25 }),
    inertia({ resistance: 12 }),
    autoScroll({ margin: 60 }),
  ],
})
```

Modifiers run in array order. Each sees the context mutated by the previous one.

---

## Custom geometry: `rectChecker` and `origin`

Every interaction (and dropzone, sortable) accepts two options that decouple the library from real `getBoundingClientRect()` / client-space coordinates:

- `rectChecker(el): DOMRect` — replace `el.getBoundingClientRect()` everywhere the library measures an element (bounds, edges, hit tests, sortable items).
- `origin: HTMLElement | 'parent' | {x, y}` — translate all pointer coordinates so `origin` is the `(0, 0)` reference instead of the viewport top-left.

### Why they exist

- **SVG / canvas editors** — client-space rects for inline SVG children are quirky; you often want element-local coords.
- **Virtualized lists** — off-screen rows have logical positions but no real DOM rect.
- **Test environments** — jsdom's default rect is all zeros; pass a stub instead of mocking.
- **Iframes, shadow-roots, coordinate-transformed ancestors** — normalize coords once, use them everywhere.

### Example — drive a drag with fully custom geometry

```ts
draggable(svgChild, {
  rectChecker: (el) => {
    // Convert SVG element bounds to client-space, or provide any other
    // coordinate system you want the library to operate in.
    const bbox = (el as SVGGraphicsElement).getBoundingClientRect()
    return bbox
  },
  origin: canvasRoot, // Pointer coords become relative to canvasRoot's top-left
  onDragMove: (e) => {
    // e.totalX/Y is now in canvas-local space.
  },
})
```

---

## Imperative API

### `cancel()`

Force-end an in-progress interaction. Fires `onCancel` and `onEnd` in that order, tears down internal state, removes global pointer listeners.

```ts
const d = draggable('#el', {
  onCancel: (e) => console.log('cancelled'),
})

// From anywhere — inside a callback, outside, another instance, etc.
d.cancel()
```

No-op when the interaction isn't active.

### `updateOptions(partial)`

Swap options without destroying the instance. Safe to call mid-interaction — `axis`, `grid` and `modifiers` take effect on the next frame, `bounds` on the next interaction; style-affecting options (cursor, touch-action) are re-applied immediately. A `Sortable` applies callbacks at once and keeps everything else for the end of the running sort.

```ts
const d = draggable('#el', { axis: 'x' })

// Later — flip to y axis without losing state:
d.updateOptions({ axis: 'y', bounds: 'parent' })
```

Callbacks **can** be updated this way, but most React / Vue users should let their integration's option-ref forwarding handle it (it does by default).

### `startFromEvent(pointerEvent)`

Kick off an interaction from a captured `PointerEvent` — bypasses movement-threshold / hold-delay checks. Useful for triggering a drag from a button click, keyboard action, or any source that has an in-flight pointer event to start from.

```ts
const d = draggable('#el')

button.addEventListener('pointerdown', (e) => {
  d.startFromEvent(e) // Drag begins immediately
})
```

---

## Interactable (combined)

```ts
import { interactable } from 'pointrix'
```

Convenience factory that creates drag, resize, and gesture instances on the same element. The library coordinates them automatically (resize takes priority over drag when the pointer is near an edge).

```ts
const ia = interactable('#widget', {
  drag: { momentum: true },
  resize: { edges: { right: true, bottom: true }, minWidth: 120 },
  gesture: true,
})

ia.drag // Draggable | null
ia.resize // Resizable | null
ia.gesture // Gesturable | null
ia.destroy()
```

Pass `true` for defaults, an options object to configure, or omit the key entirely to skip.

### `interactAll(selector, options)`

Create `interactable` instances for every matching element, returns a single `.destroy()`.

```ts
import { interactAll } from 'pointrix'

const r = interactAll('.card', { drag: true, resize: true })
r.instances // per-element results
r.destroy() // tear down everything
```

---

## Frameworks

Every binding creates one instance per element and keeps it. New closures and equal literals on a re-render cost nothing, and only options that really changed reach the instance.

Lists rendered from state should set `updateDOM: false`: pointrix then animates and reports the new order, and your framework moves the elements. Items added or removed later are picked up by themselves.

### React

```tsx
import { useDraggable, useSortable } from 'pointrix/react'

function Card() {
  const instance = useRef<Draggable>(null)
  const ref = useDraggable({ bounds: 'parent', onDragEnd: (e) => save(e.x, e.y) }, instance)
  return <div ref={ref} />
}

function List() {
  const [ids, setIds] = useState(['a', 'b', 'c'])
  const ref = useSortable({
    updateDOM: false,
    id: (el) => el.id,
    onSortEnd: ({ order }) => setIds(order!),
  })
  return (
    <ul ref={ref}>
      {ids.map((id) => (
        <li key={id} id={id}>
          {id}
        </li>
      ))}
    </ul>
  )
}
```

`usePointrix`, `useResizable`, `useGesturable`, `useDropzone` and `useInteractable` work the same way.

### Vue 3

```vue
<script setup>
import { useDraggable, vSortable } from 'pointrix/vue'
const axis = ref('x')
// An object, a ref or a getter.
const { elRef, instance } = useDraggable(() => ({ axis: axis.value }))
</script>

<template>
  <div ref="elRef" />
  <ul v-sortable="{ updateDOM: false, onSortEnd }">
    …
  </ul>
</template>
```

`app.use(PointrixPlugin)` registers all directives.

### Svelte

```svelte
<script>
  import { fromAction } from 'svelte/attachments'
  import { draggable, sortable } from 'pointrix/svelte'
</script>

<ul use:sortable={{ updateDOM: false, onSortEnd }}>
  …
</ul>
<div {@attach fromAction(draggable, () => ({ axis }))}></div>
```

### Solid

```tsx
import { createDraggable } from 'pointrix/solid'

const [axis, setAxis] = createSignal('x')
const box = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
return <div ref={box} /> // box.instance is the Draggable
```

Works with Solid 1 and 2.

### barq

```tsx
import { createDraggable, createSortable } from 'pointrix/barq'

const [axis, setAxis] = createSignal('x')
const box = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
return <div ref={box} />
```

---

## Accessibility

pointrix applies ARIA attributes and provides live screen-reader announcements for draggable, sortable, and dropzone interactions. A visually hidden `aria-live="assertive"` region and a shared instructions element are created lazily in the DOM.

Pass `aria: false` to any factory to disable ARIA management for that instance.

### Keyboard

| Key               | Draggable                                 | Sortable                                 |
| ----------------- | ----------------------------------------- | ---------------------------------------- |
| Space, Enter      | pick up, drop                             | pick up, drop                            |
| Arrows            | move by `keyboard.step`, or one grid cell | move one place, or to the next container |
| Shift with arrows | move by `keyboard.largeStep`              |                                          |
| Escape            | put back                                  | put back                                 |

Tabbing away drops. Links, buttons and fields keep their own keys. Resizing has no keyboard control yet, so offer another way to change the size, such as number fields.

### Draggable ARIA

| Attribute              | Value                                   |
| ---------------------- | --------------------------------------- |
| `tabindex`             | `0` (only if not already set)           |
| `role`                 | `button` (only if not already set)      |
| `aria-roledescription` | `draggable` (only if not already set)   |
| `aria-describedby`     | `pointrix-instructions`, after your own |
| `aria-grabbed`         | toggled `true` / `false` during drag    |

`destroy()` takes away what was added, and leaves what was yours.

### Sortable ARIA

Container: `role="listbox"`. Each item: `role="option"`, `aria-posinset`, `aria-setsize`, `aria-roledescription="sortable"`.

Live-region announcements fire on pick-up, move, and drop.

### Dropzone ARIA

`aria-dropeffect` is toggled between `"move"` (active / at-rest) and `"none"` (no compatible drag).

### Reduced motion

pointrix checks `prefers-reduced-motion: reduce` when it matters, so a changed setting applies at once, and:

- Skips drag-end rubberband transition.
- Sets sortable animation duration to 0.

You can call `prefersReducedMotion()` (exported from the main entry) in your own code to follow the same setting.

### i18n

All screen-reader strings are overridable via `setMessages()`:

```ts
import { setMessages } from 'pointrix'

setMessages({
  instructions: 'Leertaste oder Eingabetaste drücken zum Aufnehmen …',
  pickedUp: (label, pos, total) => `${label} aufgenommen, Position ${pos} von ${total}`,
  movedTo: (pos, total) => `Verschoben auf Position ${pos} von ${total}`,
  dropped: (label, pos, total) => `${label} abgelegt auf Position ${pos} von ${total}`,
  dragPickedUp: 'Aufgenommen',
  dragDropped: 'Abgelegt',
  dragCancelled: 'Abgebrochen',
  draggable: 'verschiebbar',
  sortable: 'sortierbar',
  item: (pos) => `Element ${pos}`,
})
```

Read the current set with `getMessages()`.

---

## Bundle sizes and tree-shaking

What an app ships for one import, minified and gzipped, shared parts included. `bun run size` prints this and fails when a budget is passed.

| Import                          |    Size |
| ------------------------------- | ------: |
| `pointrix/gesture`              |  3.7 KB |
| `pointrix/resize`               |  6.0 KB |
| `pointrix/drag`                 |  7.7 KB |
| `useDraggable` from any binding |  8.1 KB |
| `pointrix/sortable`             | 11.0 KB |
| drag, dropzone and sortable     | 14.3 KB |
| everything                      | 19.6 KB |

Sub-paths share their common parts, and importing one thing from `pointrix` costs the same as importing it from its sub-path.

For comparison, bundled the same way: interact.js is 29.2 KB, SortableJS 12.4 KB, and dnd-kit (`@dnd-kit/dom`) 30.8 KB for dragging and 35.4 KB for sorting.

---

## Benchmarks

Main-thread time per frame while dragging with four pointer events a frame, in headless Chromium on an Apple silicon Mac. It is read from the browser's own accounting, so it counts event handlers, animation frames, timers, style and layout alike. Each drag is checked to have really moved or sorted the item.

| Per frame, in ms   | pointrix | interact.js | SortableJS | dnd-kit |
| ------------------ | -------: | ----------: | ---------: | ------: |
| drag, 200 elements | **0.21** |        0.34 |            |    0.38 |
| sort, 100 items    | **0.53** |             |       0.74 |    1.84 |
| sort, 1,000 items  | **0.80** |             |       1.79 |    3.74 |

Setting up 1,000 sortable items takes 4.4 ms, against 0.3 ms for SortableJS and 12 ms for dnd-kit. Most of it goes into the attributes that make each item work with a keyboard and a screen reader, which SortableJS does not have. SortableJS runs in its pointer mode, since the browser's native drag cannot be scripted.

All of these fit easily in a frame on a fast machine. The difference shows on slow phones and in pages that are busy with other work. Run it yourself with `bun run bench:browser`.

---

## License

MIT
