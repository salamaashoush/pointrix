---
title: Frameworks
description: React, Vue, Svelte, Solid and barq.
---

# Frameworks

Every binding makes one instance for an element and keeps it. New closures and equal literals on a render cost nothing, and only options that really changed reach the instance.

Lists that are rendered from state need `updateDOM: false`. pointrix animates and reports the new order, and your framework moves the elements.

## React

```tsx
import { useDraggable, useSortable } from 'pointrix/react'

function Card() {
  const instance = useRef<Draggable>(null)
  const ref = useDraggable({ bounds: 'parent', onDragEnd: (e) => save(e.x, e.y) }, instance)
  return <div ref={ref} />
}

function List() {
  const [ids, setIds] = useState(['a', 'b', 'c'])
  const ref = useSortable({
    updateDOM: false,
    id: (el) => el.id,
    onSortEnd: ({ order }) => setIds(order!),
  })
  return (
    <ul ref={ref}>
      {ids.map((id) => (
        <li key={id} id={id}>
          {id}
        </li>
      ))}
    </ul>
  )
}
```

`usePointrix`, `useResizable`, `useRotatable`, `useGesturable`, `useDropzone`, `useSelectable`, `useViewport`, `useCanvasDrag`, `useGroup`, `useVirtualSortable`, `useNativeDrop` and `useInteractable` work the same way.

## Vue

```vue
<script setup>
import { useDraggable, vSortable } from 'pointrix/vue'
const axis = ref('x')
// An object, a ref or a getter.
const { elRef, instance } = useDraggable(() => ({ axis: axis.value }))
</script>

<template>
  <div ref="elRef" />
  <ul v-sortable="{ updateDOM: false, onSortEnd }">
    …
  </ul>
</template>
```

`app.use(PointrixPlugin)` registers all directives.

## Svelte

```svelte
<script>
  import { fromAction } from 'svelte/attachments'
  import { draggable, sortable } from 'pointrix/svelte'
</script>

<ul use:sortable={{ updateDOM: false, onSortEnd }}>
  …
</ul>
<div {@attach fromAction(draggable, () => ({ axis }))}></div>
```

Actions do not hand out their instance. Set your own `$state` in `onDragStart` and `onDragEnd`.

## Solid

```tsx
import { createDraggable } from 'pointrix/solid'

const [axis, setAxis] = createSignal('x')
const box = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
return <div ref={box} /> // box.instance is the Draggable
```

Works with Solid 1 and 2.

## barq

```tsx
import { createDraggable, createSortable } from 'pointrix/barq'

const [axis, setAxis] = createSignal('x')
const box = createDraggable(() => ({ axis: axis(), onDragEnd: save }))
return <div ref={box} />
```

## Render while something moves

`useInstanceState` in React and Vue, and `createInstanceState` in Solid and barq, follow the state of an instance:

```tsx
const drag = useRef<Draggable>(null)
const ref = useDraggable({}, drag)
const dragging = useInstanceState(drag, (d) => d.interacting)

return <div ref={ref} className={dragging ? 'lifted' : ''} />
```

For a drop zone, read `isOver` or `isActive`.
