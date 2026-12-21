import { defineConfig } from 'tsdown'

// One build for every entry. The parts they share, such as the drop zone
// registry, become common chunks, so mixing sub-paths gives one copy of each.
export default defineConfig({
  entry: {
    pointrix: 'src/index.ts',
    'pointrix-nano': 'src/nano.ts',
    'pointrix-drag': 'src/drag.ts',
    'pointrix-resize': 'src/resize.ts',
    'pointrix-gesture': 'src/gesture.ts',
    'pointrix-dropzone': 'src/dropzone.ts',
    'pointrix-sortable': 'src/sortable.ts',
    'pointrix-modifiers': 'src/modifiers/index.ts',
    'pointrix-react': 'src/react.ts',
    'pointrix-vue': 'src/vue.ts',
    'pointrix-barq': 'src/barq.ts',
    'pointrix-solid': 'src/solid.ts',
    'pointrix-svelte': 'src/svelte.ts',
  },
  format: ['esm', 'cjs'],
  dts: { sourcemap: false },
  minify: true,
  fixedExtension: true,
  target: 'es2022',
  platform: 'browser',
  deps: { neverBundle: ['react', 'vue', '@barqjs/core', 'solid-js'] },
})
