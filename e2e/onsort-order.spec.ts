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

test('onSort reports the current order', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    pointrix.sortable(list('ABC'), {
      id: (e: any) => e.id,
      onSort: (e: any) => window.log.push([e.oldId, e.newId, e.order.join(''), e.items.map((i: any) => i.id).join('')]),
    })
  })
  await press(page, 20, 20, [20, 70])
  await frame(page)
  expect(await page.evaluate(() => window.log)).toEqual([['A', 'A', 'BAC', 'BAC']])
  await page.mouse.up()
})
