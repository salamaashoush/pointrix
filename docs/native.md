---
title: Files and other windows
description: Take files from the desktop and things from other windows and apps, by drop, file picker or paste.
---

# Files and other windows

What comes from outside the page is dragged by the browser, and not by pointer events. `nativeDrop` takes it:

```ts
import { nativeDrop } from 'pointrix/native'

nativeDrop('#pictures', {
  accept: 'image/*',
  maxSize: 20e6,
  hoverClass: 'over',
  onDrop: ({ files, rejected }) => upload(files),
})
```

<!-- demo: files -->

Nobody can drag from the desktop with a keyboard. So the same element also opens the file picker, by a click, Enter or Space, and takes files that are pasted while it has the focus. All three end in `onDrop`. Give it an `aria-label` that says what to do.

A file that misses normally replaces the page. While there is a `nativeDrop` anywhere, that no longer happens.

## Options

| Option        | Type              | Default | Description                                                                                         |
| ------------- | ----------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `accept`      | `string \| false` | any     | Which files, as in `<input accept>`: `'image/*,.pdf'`. `false` for none.                            |
| `types`       | `string[]`        |         | Other data to take, such as `['text/uri-list', 'text/plain']`                                       |
| `multiple`    | `boolean`         | `true`  | More than one file                                                                                  |
| `maxSize`     | `number`          |         | Largest size of a file, in bytes                                                                    |
| `folders`     | `boolean`         | `false` | Look into dropped folders                                                                           |
| `pick`        | `boolean`         | `true`  | A click, Enter and Space open the file picker                                                       |
| `paste`       | `boolean`         | `true`  | Take what is pasted while the focus is inside                                                       |
| `activeClass` | `string`          |         | While something that fits is dragged over the page                                                  |
| `hoverClass`  | `string`          |         | While it is over this element                                                                       |
| `onDrop`      | `(drop) => void`  |         | Gets `files`, `rejected`, `data` by type, `via` as `'drop'`, `'pick'` or `'paste'`, and `x` and `y` |

Check files again on your server. `accept` goes by the name and by what the browser says.

`open()` on the instance opens the file picker, for a button elsewhere. `updateOptions()` and `destroy()` work as [everywhere](instances.md).

## Out of the page

`nativeDrag` lets the browser drag an element, so that it can be dropped on another window or app:

```ts
import { nativeDrag } from 'pointrix/native'

const stop = nativeDrag('#link', {
  data: { 'text/uri-list': 'https://example.com', 'text/plain': 'https://example.com' },
  onEnd: (effect) => effect !== 'none' && say('Taken'),
})
```

Use `draggable` for everything that stays in the page. The browser shows a picture of the element, which cannot be changed on the way, and touch and the keyboard do nothing here.
