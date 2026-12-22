# Changelog

## 2.0.0

The core is rewritten, and there are new parts for editors, long lists, files and drawn things. Most code for 1.x runs without changes. [Upgrading from 1.x](https://salamaashoush.github.io/pointrix/docs/upgrading/) has the exceptions.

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
- Dragging and resizing hold up under CSS transitions, `zoom`, scroll snapping, mirrored and turned parents, the top layer, right-to-left and centred layouts, and picking up no longer scrolls the page.
- A callback that throws, cancels or destroys no longer leaves an interaction or a drop zone stuck.
- A mouse release the page never saw, as after `alert()`, cancels the drag instead of leaving it stuck to the pointer.
- `autoScroll` works with smooth scrolling and scroll snapping, stops at the end of the content, and ends with the drag.
- `Sortable`: items added, removed or hidden during a sort, items in wrappers, nested lists of one group, and inline transforms of the page are handled.
- `Dropzone`: several drags at once, and zones that appear, move or are disabled during a drag.
- `destroy()` takes away only the ARIA attributes that were added. Announcements are heard inside modal dialogs.
- Text fields in web components can be used inside a draggable, and holding Space down no longer picks up and drops repeatedly.
- Options mutated in place by Svelte and Vue reach the instance.
- Class options may name several classes.
- React and Vue: callbacks added after the first render fire, and `useInteractable` adds and removes parts.

### Added

- For editors: `rotatable`, `selectable`, `viewport`, and the modifiers `guides` and `together`. Each is an import of its own, with a binding in every framework.
- `scene`, which tells the library about things that are drawn on a canvas or with WebGL. `canvasDrag`, `selectable`, `group` and `guides` take it in place of elements, and `label` makes them work with a keyboard and a screen reader.
- `align` and `distribute`, and `arrange()` of a group.
- `nextPaint`, to draw in the same frame as things move.
- `pointrix/sortable-core`, a sortable without auto-scroll.
- `Sortable.grab(item)`.
- `aspectRatio` can be a function, so Shift can keep the proportions. Events have `shiftKey`, `altKey`, `ctrlKey` and `metaKey`, and pressing one updates the interaction at once.
- `group` moves, resizes and turns several elements as one. With a `selection` it makes one box of all that is chosen, for grids, lines and limits alike.
- `parent` of `selectable`, for groups that stay, also in one another: a double click goes in, Escape out.
- Items of a `selectable`, and what is drawn, can be chosen and moved with the keyboard.
- A group keeps its angle with `angle`, and its frame stays close around it.
- `snapGrid` works for resizing.
- `virtualSortable` sorts lists that keep only the rows in view in the page.
- `nativeDrop` and `nativeDrag`, for files and other windows.
- `gamepad`, for game controllers.
- Modifiers `along`, `solid`, `spring`, `stops`, `straight` and `when`.
- A pivot: `rotatable` turns around it, `pivotHandle` lets people move it, and `resizable` can resize from it with `fromPivot`.
- Resizing with the keyboard, for handles that are elements.
- Turned and mirrored elements resize along their own sides. They used to pick the wrong edge and drift.
- Keyboard control for `Draggable` and `Sortable`. The instructions for it were announced before, but it did not exist.
- `Sortable`: grids (`axis: 'xy'`), right-to-left rows, items of different sizes, auto-scroll, `updateDOM`, `onSortCancel`, `cancel()`, drop animation, automatic refresh.
- Bindings for barq, Solid and Svelte, and `v-dropzone` and `v-interactable` for Vue.
- `onDragSettle`, `x`, `y`, `cancelled` and `input` on events, `preventClick`, `signal`, `trackpad` pinch, `Interactable.update()`.
- One drop zone gets a drag, by `priority`, nesting and order. `overlap` functions with `closestCenter`, `closestCorners`, `pointerDistance`, `pointerFirst` and `directionBiased`, `DropEvent.reject()`, `data`, zones in iframes, and announcements for zones.
- `pointrix/overlay`: drag a copy in the top layer, with your own element and drop animation.
- `Sortable`: `droppable`, `accept`, `swap`, `modifiers`, `overlay`, `easing`, `data` and `onSortStart`. A `Draggable` with `into: lists('name')`, from `pointrix/lists`, can be dropped into lists.
- `render` for `Draggable` and `Resizable`, which shows the position or size without the library touching the element.
- `Resizable`: your own elements as handles in `edges`, `momentum`, `onResizeSettle`.
- `startAxis`, `dragClass`, `holdRepeat`, `holdDelay` and `threshold` for each kind of pointer, and `keyboard.keys`.
- `grab()`, `moveBy()`, `release()` and `reflow()` on every instance. `monitor()`, `swipeOf()` and `atEnd()`.
- `restrict` takes `'window'`, selectors and functions, `restrictEdges` takes elements, and snap targets can be functions.
- `useInstanceState` for React and Vue, `createInstanceState` for Solid and barq.

### Faster

- Dragging over another list measures a few of its items instead of all of them, and moving inside a long list touches only the items that shift.
- Announcements no longer make the browser match the page's `:has()` rules again.

### Changed

- Of nested or overlapping drop zones only one gets `onDragEnter` and `onDrop`. All of them used to.
- The part of a drop zone or list that a scroller hides can no longer be dropped on.
- A `Sortable` without a `handle` sorts by touch after a hold of 250 ms, so that a finger can scroll the page. Pass `holdDelay: 0` and `touchAction: 'none'` for the old behaviour.
- `autoScroll` also scrolls what is under the pointer, not only what the element is in.
- `interactAll` picks up elements that are added later.
- `event.originalEvent` is the latest pointer event during a move. It used to be an empty one.
- The context menu stays closed during an interaction.
- `SortTransferEvent.from` can be null.
- `onSort` reports `items` and `order` as they are after the move, as `onSortEnd` does. They used to be the ones from before it.
- `inertia` gets the velocity in the pixels of the element's parent, and none along a locked axis.
- The type declarations no longer list internal members.
- `holdDelay` requires a hold. Moving early used to start the drag at once.
- Only the main mouse button starts an interaction. Pass `mouseButtons: 0` for any.
- `momentum.friction` defaults to 0.13 instead of 0.95, which took minutes to stop.
- An interaction that is cancelled by Escape or the browser puts the element back.
- Text fields inside a draggable no longer start a drag.
- `minWidth: 0` and `minHeight: 0` are respected.
- Builds target ES2022.
