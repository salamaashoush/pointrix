---
title: Choosing a library
description: How pointrix differs from interact.js, dnd-kit and SortableJS.
---

# Choosing a library

All four are good at what they were made for. This is what pointrix has and lacks next to them, compared with interact.js 1.10.29, `@dnd-kit/dom` 0.5.4 and SortableJS 1.15.

|                                                            | pointrix         | interact.js | dnd-kit      | SortableJS        |
| ---------------------------------------------------------- | ---------------- | ----------- | ------------ | ----------------- |
| Drag and drop zones                                        | yes              | yes         | yes          | no zones          |
| Sorting                                                    | yes              | no          | yes          | yes               |
| Resizing                                                   | yes              | yes         | no           | no                |
| Rotate handle, box selection, groups, guides, pan and zoom | yes              | no          | no           | no                |
| Canvas and WebGL                                           | yes              | by hand     | no           | no                |
| Pinch and turn                                             | yes              | yes         | no           | no                |
| Moves the element for you                                  | yes, or `render` | no          | yes, or not  | yes               |
| Keyboard and screen reader                                 | yes              | no          | yes          | no                |
| Bindings                                                   | 5 frameworks     | none        | 4 frameworks | separate packages |

Lists that render only the rows in view can be sorted with pointrix, by [a sortable of its own](virtual.md), and with dnd-kit.

## When another one fits better

- **SortableJS**, if you only sort simple lists, every kilobyte counts, and the keyboard does not matter.
- **dnd-kit**, if you want the library with the most examples, answers and add-ons around it for React.
- **Moveable**, if you need to skew or clip shapes. pointrix has no handles for that.
- **interact.js**, if you must support browsers from before 2022.

[Performance and size](performance.md) has the numbers.
