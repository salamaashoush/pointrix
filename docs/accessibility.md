---
title: Accessibility
description: Keyboard control and screen reader support, on by default.
---

# Accessibility

Everything here is on without any setting. `aria: false` turns it off for one instance.

## Keyboard

| Key               | Draggable                                 | Sortable                                 |
| ----------------- | ----------------------------------------- | ---------------------------------------- |
| Space, Enter      | pick up, drop                             | pick up, drop                            |
| Arrows            | move by `keyboard.step`, or one grid cell | move one place, or to the next container |
| Shift with arrows | move by `keyboard.largeStep`              |                                          |
| Escape            | put back                                  | put back                                 |

Tabbing away drops. Links, buttons and fields keep their own keys, so give a card that is a link a `handle`.

Other keys are an option:

```ts
draggable('#ship', {
  keyboard: { step: 20, keys: { w: 'up', a: 'left', s: 'down', d: 'right', x: 'toggle', q: 'cancel' } },
})
```

### Resizing and turning

A handle that is an element of your own takes focus, and arrows move it. Each press is a resize of its own, and the new size is announced. The handle of a `rotatable` works the same way, and the angle is announced. A border without a handle cannot take focus, so give keyboard users handles, each with an `aria-label`.

### Choosing several

The items of a `selectable` take the focus. Space or Enter chooses the one that has it, and Shift adds it to the others. With a [`group`](group.md) around them, arrows move all that is chosen. What is [drawn](canvas.md#keys-and-screen-readers) works the same way once it has a `label`.

## Draggable ARIA

| Attribute              | Value                                     |
| ---------------------- | ----------------------------------------- |
| `tabindex`             | `0` (only if not already set)             |
| `role`                 | `button`, or `group` with controls inside |
| `aria-roledescription` | `draggable` (only if not already set)     |
| `aria-describedby`     | `pointrix-instructions`, after your own   |
| `aria-grabbed`         | toggled `true` / `false` during drag      |

`destroy()` takes away what was added, and leaves what was yours.

## Sortable ARIA

Container: `role="listbox"`. Each item: `role="option"`, `aria-posinset`, `aria-setsize`, `aria-roledescription="sortable"`.

Live-region announcements fire on pick-up, move, and drop.

## Dropzone ARIA

Screen readers hear when a draggable comes over a zone, leaves it, and is dropped on it. A zone is named by its `aria-label` or `aria-labelledby`.

`aria-dropeffect` is toggled between `"move"` (active / at-rest) and `"none"` (no compatible drag).

## Reduced motion

pointrix checks `prefers-reduced-motion: reduce` when it matters, so a changed setting applies at once, and:

- Nothing glides back or snaps with a transition, and there is no momentum.
- Items of a sortable move without an animation, and so do overlays.

You can call `prefersReducedMotion()` (exported from the main entry) in your own code to follow the same setting.

## Other languages

All screen-reader strings are overridable via `setMessages()`:

```ts
import { setMessages } from 'pointrix'

setMessages({
  instructions: 'Leertaste oder Eingabetaste drücken zum Aufnehmen …',
  pickedUp: (label, pos, total) => `${label} aufgenommen, Position ${pos} von ${total}`,
  movedTo: (pos, total) => `Verschoben auf Position ${pos} von ${total}`,
  dropped: (label, pos, total) => `${label} abgelegt auf Position ${pos} von ${total}`,
  dragPickedUp: 'Aufgenommen',
  dragDropped: 'Abgelegt',
  dragCancelled: 'Abgebrochen',
  zoneEntered: (zone) => `Über ${zone}`,
  zoneLeft: (zone) => `${zone} verlassen`,
  zoneDropped: (zone) => `Abgelegt auf ${zone}`,
  zone: 'Ablagefläche',
  draggable: 'verschiebbar',
  sortable: 'sortierbar',
  handle: 'Griff',
  resized: (width, height) => `${width} mal ${height}`,
  turned: (degrees) => `${degrees} Grad`,
  pivoted: (x, y) => `Drehpunkt ${x} % von links, ${y} % von oben`,
  item: (pos) => `Element ${pos}`,
})
```

Read the current set with `getMessages()`.

## What is not covered

- It has not been tested with people who use a screen reader every day. If something reads badly, please open an issue.
- An item of a sortable cannot be taken to a drop zone with the keyboard. Offer a button as well.
