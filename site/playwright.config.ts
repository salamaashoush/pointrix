import { defineConfig, devices } from '@playwright/test'

// Runs against the built site, under the path it has on GitHub Pages.
export default defineConfig({
  testDir: './tests',
  outputDir: '../test-results/site',
  timeout: 20_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173/pointrix/' },
  webServer: {
    command: 'vite preview --config site/vite.config.ts --port 4173 --strictPort',
    cwd: '..',
    port: 4173,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'phone', use: { ...devices['Pixel 5'] }, testMatch: /pages/ },
  ],
})
