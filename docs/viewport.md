---
title: Pan and zoom
description: A view on something larger than the window.
---

# Pan and zoom

```ts
import { viewport } from 'pointrix/viewport'

const view = viewport('#stage', { content: '#board' })
```

<!-- demo: viewport -->

- The wheel and two fingers on a trackpad pan.
- Pinching, or Ctrl with the wheel, zooms where the pointer is. So does Cmd with the wheel.
- On a touch screen two fingers do both.
- The space bar or the middle button grabs the view, whatever is under the pointer.

Everything inside goes on working at any scale: a `draggable` stays under the pointer, and a `sortable` measures right. While something is dragged the wheel holds still.

## Options

| Option       | Type                                              | Default    | Description                                                                     |
| ------------ | ------------------------------------------------- | ---------- | ------------------------------------------------------------------------------- |
| `content`    | `string \| HTMLElement`                           |            | What is moved and scaled. Leave it out to draw the view yourself in `onChange`. |
| `min`, `max` | `number`                                          | `0.1`, `8` | Smallest and largest scale                                                      |
| `pan`        | `'space' \| 'drag'`                               | `'space'`  | `'drag'` also pans with any drag that starts on nothing else                    |
| `momentum`   | `boolean \| {friction?, minSpeed?, minVelocity?}` | `true`     | Go on after a quick release                                                     |
| `onChange`   | `({ x, y, scale }) => void`                       |            | The view changed                                                                |
| `signal`     | `AbortSignal`                                     |            | Destroy it when the signal aborts                                               |

Give the element `overflow: hidden`, and a size.

## Methods

```ts
view.view // { x, y, scale }
view.set({ x: 0, y: 0, scale: 1 })
view.panBy(100, 0)
view.zoomTo(2) // around the middle, or around a point of the window
view.fit({ x: 0, y: 0, width: 800, height: 600 }) // show all of that
view.toContent(event.clientX, event.clientY) // which point of the content is there
view.matrix // for a canvas
view.enabled = false
view.destroy()
```
