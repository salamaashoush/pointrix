import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

async function press(page: Page, x: number, y: number, ...path: Array<[number, number]>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [px, py] of path) await page.mouse.move(px, py, { steps: 5 })
}
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const mids = (page: Page, id: string) =>
  page.locator('#' + id).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2] as [number, number]
  })

test('CSS transitions on items do not lag the dragged one', async ({ page }) => {
  await page.addStyleTag({ content: 'li{transition:all 1s}' })
  await page.evaluate(() => pointrix.sortable(list('ABC')))
  await press(page, 20, 20, [20, 110])
  await frame(page)
  expect(Math.round((await mids(page, 'A'))[1])).toBe(110)
  await page.mouse.up()
  await page.waitForTimeout(300)
  expect(Math.round((await mids(page, 'A'))[1])).toBe(100)
})
