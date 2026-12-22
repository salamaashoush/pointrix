import { createApp, defineComponent, h, reactive, withDirectives } from 'vue'
import { useInteractable, vDraggable } from '../../src/vue'

const App = defineComponent({
  setup() {
    const options = reactive<{ axis: 'x' | 'y' }>({ axis: 'x' })
    const nested = reactive<{ drag: { axis: 'x' | 'y' } }>({ drag: { axis: 'x' } })
    const { elRef } = useInteractable(nested)
    const turn = () => {
      options.axis = 'y'
      nested.drag.axis = 'y'
    }
    return () =>
      h('main', [
        withDirectives(h('div', { id: 'one', style: 'left: 0' }), [[vDraggable, options]]),
        h('div', { id: 'two', style: 'left: 300px', ref: elRef }),
        h('button', { id: 'turn', onClick: turn }, 'turn'),
      ])
  },
})

createApp(App).mount('#app')
