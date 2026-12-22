import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { EXAMPLES, PAGES, afterStyles, docs } from './build/docs'

const at = (path: string) => resolve(import.meta.dirname, path)

export default defineConfig({
  root: import.meta.dirname,
  // Where GitHub Pages serves a project.
  base: '/pointrix/',
  plugins: [docs(), afterStyles],
  resolve: { alias: { pointrix: at('../src/index.ts') } },
  build: {
    outDir: at('dist'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: [
        ...['', ...EXAMPLES.map((e) => `${e}/`)].map((e) => at(`examples/${e}index.html`)),
        at('index.html'),
        at('404.html'),
        ...PAGES.map((p) => at(`docs/${p}/index.html`)),
      ],
    },
  },
})
