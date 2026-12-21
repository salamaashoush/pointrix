import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'tsdown'

/**
 * Internal members start with an underscore, and get names of one or two
 * letters here. `#private` would do the same, but breaks instances kept in a
 * proxy, such as Vue's `ref()`.
 */
function shortenInternals() {
  const code = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.includes('__tests__'))
    .map((f) => readFileSync(`src/${f}`, 'utf8'))
    .join('\n')
  const uses = new Map<string, number>()
  for (const [name] of code.matchAll(/\b_[a-z]\w*/gi)) uses.set(name, (uses.get(name) ?? 0) + 1)
  const byUse = [...uses.keys()].sort((a, b) => uses.get(b)! - uses.get(a)!)
  const short = new Map(byUse.map((name, i) => [name, `_${i.toString(36)}`]))
  return {
    name: 'shorten-internals',
    transform(source: string, id: string) {
      if (!/src\/.*\.ts$/.test(id) || id.endsWith('.d.ts')) return
      return { code: source.replace(/\b_[a-z]\w*/gi, (name) => short.get(name) ?? name), map: null }
    },
  }
}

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
  plugins: [shortenInternals()],
  fixedExtension: true,
  target: 'es2022',
  platform: 'browser',
  deps: { neverBundle: ['react', 'vue', '@barqjs/core', 'solid-js'] },
})
