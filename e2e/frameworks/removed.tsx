import { createSignal, Show } from '@barqjs/core'
import { render } from '@barqjs/web'
import { createDraggable, createDropzone } from '../../src/barq'

function App() {
  const [shown, setShown] = createSignal(true)
  const [seen, setSeen] = createSignal('')
  const box = createDraggable({ droppable: true })
  const zone = createDropzone({ onActivate: () => setSeen((s) => s + 'activated ') })
  return (
    <main>
      <div id="box" ref={box} />
      <Show when={shown()}>
        <div id="zone" ref={zone} />
      </Show>
      <button
        id="toggle"
        type="button"
        onClick={() => {
          setShown((s) => !s)
          setTimeout(() => setSeen((s) => s + (zone.instance ? 'instance ' : 'none ')))
        }}
      >
        toggle
      </button>
      <output id="state">{seen()}</output>
    </main>
  )
}

render(() => <App />, document.getElementById('app')!)
