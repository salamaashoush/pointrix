---
title: Long lists
description: Sort lists of any length that keep only the rows in view in the page.
---

# Long lists

A list of thousands of rows usually has only those in view in the page. `sortable` needs its items there, and cancels when the one that is dragged goes away. `virtualSortable` works by numbers, so rows may come and go while it drags.

```ts
import { virtualSortable } from 'pointrix/virtual'

virtualSortable('#rows', {
  count: () => songs.length,
  size: 52,
  onSortEnd({ oldIndex, newIndex }) {
    songs.splice(newIndex, 0, ...songs.splice(oldIndex, 1))
    render()
  },
})
```

<!-- demo: rows -->

It does not render the rows. That is up to you, or to a library for virtual lists. Each row needs its place in the whole list as `data-index`, which TanStack Virtual sets already:

```html
<div id="rows" style="height: 520000px; position: relative">
  <div data-index="41" style="position: absolute; transform: translateY(2132px)">Song 42</div>
</div>
```

Rows make room with the CSS property `translate`, so the `transform` that places them is left alone. A copy of the row follows the pointer. The copy is put beside the row, so take rows away one by one, and do not empty the element.

## Options

It takes `threshold`, `holdDelay`, `touchAction`, `allowFrom`, `ignoreFrom` and `signal` from [the options every interaction has](getting-started.md#options-every-interaction-has), and these:

| Option              | Type                                          | Default             | Description                                                                  |
| ------------------- | --------------------------------------------- | ------------------- | ---------------------------------------------------------------------------- |
| `count`             | `number \| () => number`                      |                     | How many rows the whole list has                                             |
| `size`              | `number \| (index) => number`                 |                     | The height of a row in pixels, or its width with `axis: 'x'`                 |
| `gap`               | `number`                                      | `0`                 | Between two rows                                                             |
| `axis`              | `'x' \| 'y'`                                  | `'y'`               |                                                                              |
| `index`             | `(row) => number`                             | its `data-index`    | The place of a row element in the whole list                                 |
| `handle`            | `string`                                      |                     | What a row is dragged by                                                     |
| `dragClass`         | `string`                                      | `sortable-dragging` | On the row in the list while it is dragged                                   |
| `overlay`           | `Overlay`                                     | `overlay()`         | [What follows the pointer](overlay.md)                                       |
| `animationDuration` | `number`                                      | `200`               | How long the others take to make room, in ms                                 |
| `autoScroll`        | `boolean \| {speed?, margin?, acceleration?}` | `true`              | Scroll near the edges                                                        |
| `keyboard`          | `boolean \| {keys?}`                          | `true`              | Space or Enter picks up and drops, arrows move, Escape puts back             |
| `scrollTo`          | `(index) => void`                             |                     | Bring a row into view while sorting with keys. By default it scrolls itself. |
| `aria`              | `boolean`                                     | `true`              | Roles, places in the list, and announcements                                 |

## Callbacks

`onSortStart({ index })`, `onSort({ oldIndex, newIndex })` whenever the place changes, `onSortEnd({ oldIndex, newIndex })`, and `onSortCancel(index)`.

Screen readers hear the place in the whole list, such as "position 42 of 10,000". With keys, the focus is on the moved row afterwards, also when that is a new element.

Finding the place takes a few steps however long the list is. With a function for `size`, the sizes are added up once when a drag starts.
