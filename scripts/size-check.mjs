// Bundles what an app would import, minified with its shared parts, and holds it to a budget.
import { gzipSync } from 'node:zlib'

const KB = 1024
const cases = [
  ['drag', `export { draggable } from './dist/pointrix-drag.mjs'`, 9.3 * KB],
  ['drag, from the main entry', `export { draggable } from './dist/pointrix.mjs'`, 9.3 * KB],
  ['resize', `export { resizable } from './dist/pointrix-resize.mjs'`, 9.9 * KB],
  ['gesture', `export { gesturable } from './dist/pointrix-gesture.mjs'`, 4.5 * KB],
  ['sortable', `export { sortable } from './dist/pointrix-sortable.mjs'`, 13.5 * KB],
  ['sortable-core', `export { sortable } from './dist/pointrix-sortable-core.mjs'`, 12.2 * KB],
  ['rotate', `export { rotatable } from './dist/pointrix-rotate.mjs'`, 7.9 * KB],
  ['viewport', `export { viewport } from './dist/pointrix-viewport.mjs'`, 6 * KB],
  ['select', `export { selectable } from './dist/pointrix-select.mjs'`, 5.9 * KB],
  ['group', `export { group } from './dist/pointrix-group.mjs'`, 16.7 * KB],
  ['arrange', `export { align, distribute } from './dist/pointrix-arrange.mjs'`, 0.6 * KB],
  ['virtual', `export { virtualSortable } from './dist/pointrix-virtual.mjs'`, 10 * KB],
  ['native', `export { nativeDrop } from './dist/pointrix-native.mjs'`, 2.1 * KB],
  ['gamepad', `export { gamepad } from './dist/pointrix-gamepad.mjs'`, 1.1 * KB],
  ...Object.entries({ along: 1.1, solid: 0.9, spring: 0.6, stops: 0.4, straight: 0.3, when: 0.2 }).map(
    ([name, limit]) => [name, `export { ${name} } from './dist/pointrix-modifiers.mjs'`, limit * KB],
  ),
  ['canvas', `export { canvasDrag } from './dist/pointrix-canvas.mjs'`, 11.3 * KB],
  [
    'an editor',
    `export { draggable } from './dist/pointrix-drag.mjs'
     export { resizable } from './dist/pointrix-resize.mjs'
     export { rotatable } from './dist/pointrix-rotate.mjs'
     export { selectable } from './dist/pointrix-select.mjs'
     export { viewport } from './dist/pointrix-viewport.mjs'
     export { guides, together } from './dist/pointrix-modifiers.mjs'`,
    20.5 * KB,
  ],
  [
    'drag, drop and sort',
    `export { draggable } from './dist/pointrix-drag.mjs'
     export { dropzone } from './dist/pointrix-dropzone.mjs'
     export { sortable } from './dist/pointrix-sortable.mjs'`,
    18.5 * KB,
  ],
  ['react: useDraggable', `export { useDraggable } from './dist/pointrix-react.mjs'`, 9.7 * KB],
  ['barq: createDraggable', `export { createDraggable } from './dist/pointrix-barq.mjs'`, 9.7 * KB],
  ['everything', `export * from './dist/pointrix.mjs'`, 46 * KB],
]

let failed = false
for (const [name, code, limit] of cases) {
  const result = await Bun.build({
    entrypoints: ['entry'],
    minify: true,
    target: 'browser',
    external: ['react', 'vue', 'solid-js', '@barqjs/core'],
    plugins: [
      {
        name: 'entry',
        setup(build) {
          build.onResolve({ filter: /^entry$/ }, () => ({ path: 'entry', namespace: 'virtual' }))
          build.onResolve({ filter: /^\.\/dist/, namespace: 'virtual' }, (a) => ({
            path: `${process.cwd()}/${a.path}`,
          }))
          build.onLoad({ filter: /.*/, namespace: 'virtual' }, () => ({ contents: code, loader: 'js' }))
        },
      },
    ],
  })
  const size = gzipSync(await result.outputs[0].text(), { level: 9 }).length
  const ok = size <= limit
  failed ||= !ok
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(28)}${(size / KB).toFixed(1).padStart(6)} KB gzip, limit ${limit / KB}`,
  )
}
process.exit(failed ? 1 : 0)
