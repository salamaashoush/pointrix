import barq from '@barqjs/vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// Serves the demos and the pages the browser tests drive.
export default defineConfig({
  plugins: [barq(), svelte()],
  // barq turns bundled dev on, which serves index.html and no other page.
  experimental: { bundledDev: false },
  // Its hot reload would also wrap the React components.
  server: { hmr: false },
})
