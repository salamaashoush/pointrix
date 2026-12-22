---
title: Performance and size
description: What it costs to ship and to run, next to other libraries.
---

# Performance and size

## Per frame

| Per frame, in ms   | pointrix | interact.js | SortableJS | dnd-kit |
| ------------------ | -------: | ----------: | ---------: | ------: |
| drag, 200 elements | **0.19** |        0.35 |            |    0.42 |
| sort, 100 items    | **0.53** |             |       0.67 |    1.60 |
| sort, 1,000 items  | **0.84** |             |       1.84 |    3.16 |

Milliseconds of main thread per frame, less is better. The drag sends four pointer events a frame, in headless Chromium on an Apple silicon Mac. The numbers come from the browser's own accounting, so handlers, animation frames, style and layout all count. Each run checks that the item really moved.

All of these fit in a frame on a fast machine. The difference shows on slow phones and in busy pages. Run it yourself with `bun run bench:browser`.

## Setup

Making 1,000 items sortable takes 4.5 ms. SortableJS takes 0.3 ms and dnd-kit 11 ms. Most of it goes into the attributes that make each item work with a keyboard and a screen reader, which SortableJS does not have.

## Size

| Import                          |    Size |
| ------------------------------- | ------: |
| `pointrix/gesture`              |  4.1 KB |
| `pointrix/resize`               |  9.1 KB |
| `pointrix/drag`                 |  8.9 KB |
| `useDraggable` from any binding |  9.4 KB |
| `pointrix/sortable`             | 13.6 KB |
| drag, dropzone and sortable     | 18.0 KB |
| everything                      | 26.1 KB |

Minified and gzipped, shared parts included. Bundled the same way, interact.js is 29.2 KB, SortableJS 12.4 KB, and dnd-kit 30.8 KB for dragging and 35.4 KB for sorting. So for sorting alone SortableJS is smaller, without keyboard control.

`bun run size` prints these numbers, and CI fails when a budget is passed.

## Why it is fast

- All moves of a frame are applied together, in one callback for the whole page.
- Rectangles are measured when something starts or scrolls, and not while it moves.
- A list has one listener, however long it is, and a move touches only the items that shift.
- Events and contexts are reused, so a drag makes next to no garbage.
