import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('destroy leaves nothing', async ({ page }) => {
  const html = await page.evaluate(() => {
    const ul = list('AB')
    ul.removeAttribute('style')
    const before = ul.outerHTML
    pointrix.sortable(ul).destroy()
    return [before, ul.outerHTML.replaceAll(' style=""', '')]
  })
  expect(html[1]).toBe(html[0].replaceAll(' style=""', ''))
})
