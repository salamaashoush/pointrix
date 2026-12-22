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

## In an editor

| Per frame, in ms               | pointrix | Moveable | Selecto |
| ------------------------------ | -------: | -------: | ------: |
| move 200 elements together     | **1.85** |     55.0 |         |
| align to 1,000 elements        | **0.25** |     13.7 |         |
| draw a box over 1,000 elements | **0.44** |          |    17.4 |

Measured the same way, three runs each, with Moveable 0.53 and Selecto 1.26. Moveable also draws its own frame around every element it moves, which pointrix leaves to you, and that is part of its time.

The newer blocks have nothing to compare with here. In ms of main thread per frame, in Chromium on the same kind of machine: resizing 200 elements as a [group](group.md) takes 0.92, sorting in a [list of 100,000 rows](virtual.md) 0.32, and dragging among 1,000 [walls](recipes.md#walls) 0.28.

## Setup

Making 1,000 items sortable takes 4.5 ms. SortableJS takes 0.3 ms and dnd-kit 11 ms. Most of it goes into the attributes that make each item work with a keyboard and a screen reader, which SortableJS does not have.

## Size

| Import                                                       |    Size |
| ------------------------------------------------------------ | ------: |
| `pointrix/arrange`                                           |  0.5 KB |
| `pointrix/gamepad`                                           |  1.0 KB |
| `pointrix/native`                                            |  1.9 KB |
| `pointrix/gesture`                                           |  4.3 KB |
| `pointrix/select`                                            |  5.8 KB |
| `pointrix/viewport`                                          |  5.6 KB |
| `pointrix/rotate`                                            |  7.8 KB |
| `pointrix/drag`                                              |  9.2 KB |
| `pointrix/resize`                                            |  9.8 KB |
| `useDraggable` from any binding                              |  9.6 KB |
| `pointrix/virtual`                                           |  9.5 KB |
| `pointrix/canvas`                                            | 11.2 KB |
| `pointrix/sortable-core`                                     | 12.1 KB |
| `pointrix/sortable`                                          | 13.3 KB |
| `pointrix/group`                                             | 16.8 KB |
| an editor: drag, resize, rotate, select, viewport and guides | 20.1 KB |
| drag, dropzone and sortable                                  | 17.9 KB |
| everything                                                   | 45.7 KB |

Modifiers add 0.1 to 2.4 KB each. Minified and gzipped, shared parts included. Bundled the same way, interact.js is 29.2 KB, SortableJS 12.4 KB, and dnd-kit 30.8 KB for dragging and 35.4 KB for sorting. So SortableJS is a little smaller than `pointrix/sortable` and a little larger than `sortable-core`, and has no keyboard control. Moveable is 75.5 KB, and Selecto, which chooses with a box, another 18.3 KB.

`bun run size` prints these numbers, and CI fails when a budget is passed.

## Why it is fast

- All moves of a frame are applied together, in one callback for the whole page.
- Rectangles are measured when something starts or scrolls, and not while it moves.
- A list has one listener, however long it is, and a move touches only the items that shift.
- Events and contexts are reused, so a drag makes next to no garbage.
