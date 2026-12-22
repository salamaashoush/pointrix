import { createSignal, For, Show } from '@barqjs/core'
import { render } from '@barqjs/web'
import { createDraggable, createSortable } from '../../src/barq'

function App() {
  const [items, setItems] = createSignal(['a', 'b', 'c', 'd'])
  const [axis, setAxis] = createSignal<'x' | 'y'>('x')
  const [ends, setEnds] = createSignal(0)
  const [shown, setShown] = createSignal(true)
  const box = createDraggable(() => ({ axis: axis(), onDragEnd: () => setEnds((n) => n + 1) }))
  const list = createSortable({
    updateDOM: false,
    id: (el) => el.id,
    onSortEnd: ({ order }) => setItems(order!),
  })
  return (
    <main>
      <ul id="list" ref={list}>
        <For each={items()}>{(item) => <li id={item}>{item}</li>}</For>
      </ul>
      <Show when={shown()}>
        <div id="box" ref={box} />
      </Show>
      <button id="axis" type="button" onClick={() => setAxis('y')}>
        axis
      </button>
      <button id="add" type="button" onClick={() => setItems((l) => [...l, 'e'])}>
        add
      </button>
      <button id="toggle" type="button" onClick={() => setShown((s) => !s)}>
        toggle
      </button>
      <output id="state">
        {items().join('')} {ends()}
      </output>
    </main>
  )
}

render(() => <App />, document.getElementById('app')!)
