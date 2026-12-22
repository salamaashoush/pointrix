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

test('dropping on a list destroyed or disabled mid-drag', async ({ page }) => {
  await page.evaluate(() => {
    window.adds = 0
    window.a = pointrix.sortable(list('AB', 'position:absolute;width:100px;height:200px'), { group: 'g' })
    window.b = pointrix.sortable(list('CD', 'position:absolute;left:200px;width:100px;height:200px'), {
      group: 'g',
      onAdd: () => window.adds++,
    })
  })
  await press(page, 20, 20, [220, 60])
  await page.evaluate(() => window.b.destroy())
  await page.mouse.up()
  expect(await lists(page)).toEqual(['AB', 'CD'])
  expect(await page.evaluate(() => window.adds)).toBe(0)
})
