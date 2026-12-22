import { createApp, defineComponent, h, ref } from 'vue'
import { useDraggable, useSortable } from '../../src/vue'

const App = defineComponent({
  setup() {
    const items = ref(['a', 'b', 'c', 'd'])
    const axis = ref<'x' | 'y'>('x')
    const ends = ref(0)
    const shown = ref(true)
    const box = useDraggable(() => ({ axis: axis.value, onDragEnd: () => void ends.value++ }))
    const list = useSortable({
      updateDOM: false,
      id: (el) => el.id,
      onSortEnd: ({ order }) => void (items.value = order!),
    })
    return () =>
      h('main', [
        h(
          'ul',
          { id: 'list', ref: list.elRef },
          items.value.map((i) => h('li', { key: i, id: i }, i)),
        ),
        shown.value ? h('div', { id: 'box', ref: box.elRef }) : null,
        h('button', { id: 'axis', onClick: () => (axis.value = 'y') }, 'axis'),
        h('button', { id: 'add', onClick: () => items.value.push('e') }, 'add'),
        h('button', { id: 'toggle', onClick: () => (shown.value = !shown.value) }, 'toggle'),
        h('output', { id: 'state' }, `${items.value.join('')} ${ends.value}`),
      ])
  },
})

createApp(App).mount('#app')
