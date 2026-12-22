<script lang="ts">
  import { draggable, interactable } from '../../src/svelte'

  let options = $state<{ axis: 'x' | 'y' }>({ axis: 'x' })
  let nested = $state<{ drag: { axis: 'x' | 'y' } }>({ drag: { axis: 'x' } })
  function turn() {
    options.axis = 'y'
    nested.drag.axis = 'y'
  }
</script>

<div id="one" style="left: 0" use:draggable={options}></div>
<div id="two" style="left: 300px" use:interactable={nested}></div>
<button id="turn" onclick={turn}>turn</button>
