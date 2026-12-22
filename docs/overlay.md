---
title: Overlay
description: Drag a copy in the top layer, where nothing clips it.
---

# Overlay

A dragged element cannot leave a parent with `overflow: hidden`. With an overlay a copy follows the pointer above everything else on the page, and the element keeps its place.

```ts
import { draggable } from 'pointrix/drag'
import { overlay } from 'pointrix/overlay'

draggable('#card', {
  droppable: true,
  dragClass: 'dimmed',
  overlay: overlay({ className: 'lifted' }),
})
```

<!-- demo: board -->

Drop zones go by the copy. In a `sortable` the item shows where it would go, while the copy follows the pointer.

It is an import of its own, so apps without overlays do not ship it.

## Options

| Option      | Type                                                         | Description                                                                                                  |
| ----------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `className` | `string`                                                     | Classes for the copy                                                                                         |
| `element`   | `(source) => HTMLElement`                                    | Make what is shown, instead of a copy                                                                        |
| `drop`      | `{duration?, easing?} \| (copy, landing) => Promise \| null` | How the copy goes to its place at the end. A function animates it itself. A copy that a zone took just goes. |

## Your own preview

```ts
overlay({
  element: () => {
    const badge = document.createElement('div')
    badge.textContent = `${selected.size} files`
    return badge
  },
})
```

## Your own ending

A function gets the copy and the element it goes to, and returns a promise. The copy is taken away when that settles.

```ts
overlay({
  drop: (copy) => copy.animate({ opacity: 0, scale: 0.5 }, 200).finished,
})
```
