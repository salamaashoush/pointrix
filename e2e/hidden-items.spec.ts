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
const lists = (page: Page) =>
  page.locator('ul').evaluateAll((els) => els.map((el) => [...el.children].map((c) => c.id).join('')))

test('hidden items do not shift the index', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABCD')
    ;(ul.children[1] as HTMLElement).style.display = 'none'
    pointrix.sortable(ul)
  })
  await press(page, 20, 100, [20, 5])
  await page.mouse.up()
  expect(await lists(page)).toEqual(['DABC'])
})

test('a hidden last item does not reverse the list', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABCD', 'margin-top:50px')
    ;(ul.children[3] as HTMLElement).style.display = 'none'
    pointrix.sortable(ul)
  })
  await press(page, 20, 70, [20, 160])
  await page.mouse.up()
  expect(await lists(page)).toEqual(['BCAD'])
})
