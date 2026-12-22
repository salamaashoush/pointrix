import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Without this Node gets the server builds, where effects do not run.
  resolve: { conditions: ['browser', 'development'] },
  test: {
    globals: true,
    server: { deps: { inline: [/solid-js/, /@solidjs/, /@barqjs/] } },
    environment: 'jsdom',
    exclude: ['node_modules', 'dist', 'e2e', 'site'],
    coverage: {
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'dist/', '*.config.js', 'e2e/'],
    },
  },
})
