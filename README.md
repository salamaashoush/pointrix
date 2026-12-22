# pointrix

Drag, drop, resize, rotate, sort and pinch for the web, with no dependencies.

**[Try it](https://salamaashoush.github.io/pointrix/)** · [Examples](https://salamaashoush.github.io/pointrix/examples/) · [Docs](https://salamaashoush.github.io/pointrix/docs/getting-started/) · [Changelog](CHANGELOG.md)

[![A photo with handles, a list and a note on a small workspace, beside the words: Make anything movable](site/public/og.png)](https://salamaashoush.github.io/pointrix/)

> The `main` branch and the docs are at 2.0, which is not on npm yet. `npm install pointrix` still gives you 1.1.0.

```bash
npm install pointrix
```

```ts
import { draggable } from 'pointrix/drag'
import { sortable } from 'pointrix/sortable'

draggable('#card', { bounds: 'parent', momentum: true })

sortable('#tasks', {
  id: (el) => el.dataset.id,
  onSortEnd: ({ order }) => save(order),
})
```

## Why this one

- **It stays under the pointer.** Also inside parents that are scaled, turned, zoomed or scrolled. Elements keep their own rotation, and Escape puts them back.
- **It works without a mouse.** Fingers, pens and the keyboard do the same things, and screen readers hear what happens.
- **It is quick.** Sorting 1,000 items takes 0.84 ms of main thread per frame, next to 1.84 for SortableJS and 3.16 for dnd-kit. [How that was measured](docs/performance.md)
- **You ship what you use.** 9.2 KB gzipped for dragging, 13.3 KB for sorting, 43.5 KB for everything.
- **It is enough for an editor.** Handles that turn and resize, box selection, alignment lines, pan and zoom, and all of it on a canvas or in WebGL as well. With dragging, 19.1 KB. [See one](https://salamaashoush.github.io/pointrix/examples/design/)
- **The hard parts are there.** Sheets that rest in a few places, sliders on a curve, walls, springs, lists of thousands of rows, files from the desktop, and a game controller. [Try them](https://salamaashoush.github.io/pointrix/docs/recipes/)
- **It fits your framework.** React, Vue, Svelte, Solid and barq.

[Choosing a library](docs/comparison.md) says when another one fits better.

## Docs

|              |                                                                                                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start        | [Getting started](docs/getting-started.md), [Building blocks](docs/recipes.md), [Frameworks](docs/frameworks.md), [Upgrading from 1.x](docs/upgrading.md)                                                                                                              |
| Interactions | [Draggable](docs/draggable.md), [Drop zones](docs/dropzone.md), [Sortable](docs/sortable.md), [Long lists](docs/virtual.md), [Files and other windows](docs/native.md), [Resizable](docs/resizable.md), [Rotatable](docs/rotatable.md), [Gestures](docs/gesturable.md) |
| Editors      | [Selecting](docs/selectable.md), [Groups](docs/group.md), [Pan and zoom](docs/viewport.md), [Canvas and WebGL](docs/canvas.md)                                                                                                                                         |
| More         | [Overlay](docs/overlay.md), [Modifiers](docs/modifiers.md), [Instances](docs/instances.md), [Accessibility](docs/accessibility.md)                                                                                                                                     |
| Background   | [Performance and size](docs/performance.md), [Choosing a library](docs/comparison.md)                                                                                                                                                                                  |

## Work on it

It needs [bun](https://bun.sh).

```bash
bun install
bun run test                    # unit tests
bun run build && bun run test:e2e  # browser tests
bun run site                    # this website, at localhost:5173/pointrix/
```

The website is made from `docs/*.md`, so a change there changes both.

## License

[MIT](LICENSE)
