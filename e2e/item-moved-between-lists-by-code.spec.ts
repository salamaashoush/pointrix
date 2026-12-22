import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('item moved by code to an older list keeps its touch-action', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const a = list('AB')
    const b = list('CD')
    pointrix.sortable(a)
    pointrix.sortable(b)
    a.append(b.children[0])
    await new Promise((done) => setTimeout(done, 50))
    const c = document.getElementById('C')!
    return [c.style.touchAction, c.style.cursor, c.getAttribute('aria-posinset')]
  })
  expect(r).toEqual(['manipulation', 'grab', '3'])
})
