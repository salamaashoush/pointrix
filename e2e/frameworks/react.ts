import { createElement as h, StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useDraggable, useSortable } from '../../src/react'

function App() {
  const [items, setItems] = useState(['a', 'b', 'c', 'd'])
  const [axis, setAxis] = useState<'x' | 'y'>('x')
  const [ends, setEnds] = useState(0)
  const [shown, setShown] = useState(true)
  const box = useDraggable({ axis, onDragEnd: () => setEnds(ends + 1) })
  const list = useSortable({
    updateDOM: false,
    id: (el) => el.id,
    onSortEnd: ({ order }) => setItems(order!),
  })
  return h(
    'main',
    null,
    h('ul', { id: 'list', ref: list }, ...items.map((i) => h('li', { key: i, id: i }, i))),
    shown && h('div', { id: 'box', ref: box }),
    h('button', { id: 'axis', onClick: () => setAxis('y') }, 'axis'),
    h('button', { id: 'add', onClick: () => setItems([...items, 'e']) }, 'add'),
    h('button', { id: 'toggle', onClick: () => setShown(!shown) }, 'toggle'),
    h('output', { id: 'state' }, `${items.join('')} ${ends}`),
  )
}

createRoot(document.getElementById('app')!).render(h(StrictMode, null, h(App)))
