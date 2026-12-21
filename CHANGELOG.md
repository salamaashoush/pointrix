# Changelog

## 2.0.0 (unreleased)

### Fixed

- A cancelled drag no longer drops: `pointercancel` used to fire `onDrop` and reorder lists.
- Movement between the last frame and release is no longer lost.
- `pointrix/drag` and `pointrix/dropzone` now work together. Each sub-path had its own copy of the drop zone registry.
- Elements keep their rotation and scale, and follow the pointer inside scaled, rotated and scrolling parents.
- `autoScroll` reads the pointer instead of the element's offset, and keeps scrolling while the pointer rests at the edge.
- `inertia` works on release. It was always given a velocity of zero.
- `Resizable` no longer forces `position: relative`, and keeps the opposite edge in place with a ratio, grid or limit.
- A drag no longer clicks the link it started on, starts a native image drag, or gets lost over an iframe.
- Only the inner of two nested draggables moves. One finger can drag an element that also has a gesture.
- `updateOptions({ onStart })` no longer switches dragging off.
- Holding still before release no longer throws the element.
- `Sortable.enabled = false` disables the sortable.
- React and Vue: callbacks added after the first render fire, and `useInteractable` adds and removes parts.

### Added

- Keyboard control for `Draggable` and `Sortable`. The instructions for it were announced before, but it did not exist.
- `Sortable`: grids (`axis: 'xy'`), right-to-left rows, items of different sizes, auto-scroll, `updateDOM`, `onSortCancel`, `cancel()`, drop animation, automatic refresh.
- Bindings for barq, Solid and Svelte, and `v-dropzone` and `v-interactable` for Vue.
- `onDragSettle`, `x`, `y`, `cancelled` and `input` on events, `preventClick`, `signal`, `trackpad` pinch, `Interactable.update()`.

### Changed

- `holdDelay` requires a hold. Moving early used to start the drag at once.
- Only the main mouse button starts an interaction. Pass `mouseButtons: 0` for any.
- `momentum.friction` defaults to 0.13 instead of 0.95, which took minutes to stop.
- An interaction that is cancelled by Escape or the browser puts the element back.
- Text fields inside a draggable no longer start a drag.
- `minWidth: 0` and `minHeight: 0` are respected.
- Builds target ES2022.
