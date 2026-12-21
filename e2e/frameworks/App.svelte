<script lang="ts">
  import { fromAction } from 'svelte/attachments'
  import { draggable, sortable } from '../../src/svelte'

  let items = $state(['a', 'b', 'c', 'd'])
  let axis = $state<'x' | 'y'>('x')
  let ends = $state(0)
  let shown = $state(true)
</script>

<ul id="list" use:sortable={{ updateDOM: false, id: (el) => el.id, onSortEnd: ({ order }) => (items = order!) }}>
  {#each items as item (item)}<li id={item}>{item}</li>{/each}
</ul>
{#if shown}
  <div id="box" {@attach fromAction(draggable, () => ({ axis, onDragEnd: () => ends++ }))}></div>
{/if}
<button id="axis" onclick={() => (axis = 'y')}>axis</button>
<button id="add" onclick={() => items.push('e')}>add</button>
<button id="toggle" onclick={() => (shown = !shown)}>toggle</button>
<output id="state">{items.join('')} {ends}</output>
