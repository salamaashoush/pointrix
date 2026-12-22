import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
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

/** The declarations would go on promising the long names, which are not there at run time. */
function hideInternals() {
  const member =
    /^  (?:\/\*\*(?:(?!\*\/)[^])*\*\/\n  )?(?:(?:private|protected|static|readonly|get|set) )*_[a-z]\w*\b[^]*?;\n(?=  [^\s}]|\})/gim
  for (const f of readdirSync('dist')) {
    if (!/\.d\.[mc]ts$/.test(f)) continue
    const code = readFileSync(`dist/${f}`, 'utf8').replace(member, '')
    const left = /^  (?:\w+ )*_[a-z]\w*/im.exec(code)
    if (left) throw new Error(`dist/${f} still declares ${left[0].trim()}`)
    writeFileSync(`dist/${f}`, code)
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
    'pointrix-sortable-core': 'src/sortable-core.ts',
    'pointrix-overlay': 'src/overlay.ts',
    'pointrix-lists': 'src/lists.ts',
    'pointrix-rotate': 'src/rotate.ts',
    'pointrix-viewport': 'src/viewport.ts',
    'pointrix-select': 'src/select.ts',
    'pointrix-canvas': 'src/canvas.ts',
    'pointrix-group': 'src/group.ts',
    'pointrix-arrange': 'src/arrange.ts',
    'pointrix-virtual': 'src/virtual.ts',
    'pointrix-native': 'src/native.ts',
    'pointrix-gamepad': 'src/gamepad.ts',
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
  hooks: { 'build:done': hideInternals },
  fixedExtension: true,
  target: 'es2022',
  platform: 'browser',
  deps: { neverBundle: ['react', 'vue', '@barqjs/core', 'solid-js'] },
})
