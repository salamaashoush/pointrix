---
title: Upgrading from 1.x
description: What changed in 2.0, and what to do about it.
---

# Upgrading from 1.x

Most code runs without changes. These are the places to look at, the likely ones first. The [changelog](https://github.com/salamaashoush/pointrix/blob/main/CHANGELOG.md) has everything.

## Dragging

- Only the main mouse button starts a drag. For any button pass `mouseButtons: 0`.
- `holdDelay` now needs a hold. Moving early used to start the drag at once, and now leaves the gesture to the browser.
- Text fields inside a draggable no longer start a drag.
- The context menu stays closed while something is dragged.
- `autoScroll` also scrolls what is under the pointer, not only what the element is in.
- Escape puts the element back, and so does the browser when it takes the pointer over.
- `momentum.friction` is 0.13 by default instead of 0.95, which took minutes to stop.
- `event.originalEvent` is the real pointer event during a move. It used to be empty.

## Drop zones

- Of nested or overlapping zones only one gets the drop. All of them used to. If an outer zone must hear of a drop, call its code from the inner one.
- What a scroller hides of a zone can no longer be dropped on.
- A cancelled drag no longer drops.

## Several elements

- `interactAll` also picks up elements that are added later.
- Of two nested draggables only the inner one moves.

## Sorting

- `onSort` reports `items` and `order` as they are after the move. They used to be the ones from before.
- Without a `handle`, a finger sorts after a hold of 250 ms, so that it can scroll the page. For the old behaviour pass `holdDelay: 0` and `touchAction: 'none'`.
- Items can now be moved with the keyboard, so they take focus. Pass `keyboard: false` if yours must not.
- `SortTransferEvent.from` can be null, when a `draggable` was dropped into the list.

## Resizing

- `minWidth: 0` and `minHeight: 0` are respected.
- The library no longer sets `position: relative`.

## Browsers

The build targets ES2022, and uses what came with Chrome and Edge 95, Firefox 93 and Safari 15.4. The tests run in current versions of Chromium, Firefox and WebKit.
