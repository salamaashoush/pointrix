import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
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

test('group with items deeper than the container', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluate(() => {
    for (const [l, x] of [
      ['AB', 0],
      ['CD', 300],
    ] as const) {
      const d = box(x, 0, 'width:200px;height:300px')
      d.append(list(l))
      pointrix.sortable(d, { group: 'g', items: 'li' })
    }
  })
  await press(page, 20, 20, [320, 50])
  await page.mouse.up()
  expect(errors).toEqual([])
  expect(await lists(page)).toEqual(['B', 'CAD'])
})

test('group, deeper items, end of list', async ({ page }) => {
  await page.evaluate(() => {
    for (const [l, x] of [
      ['AB', 0],
      ['CD', 300],
    ] as const) {
      const d = box(x, 0, 'width:200px;height:300px')
      d.append(list(l))
      pointrix.sortable(d, { group: 'g', items: 'li' })
    }
  })
  await press(page, 20, 20, [320, 200])
  await page.mouse.up()
  expect(await lists(page)).toEqual(['B', 'CDA'])
})

test('sections: lands at the end of the first one, where the gap was', async ({ page }) => {
  await page.evaluate(() => {
    const d = box(0, 0, 'width:200px;height:300px')
    d.append(list('AB'), list('CD', 'margin-top:60px'))
    pointrix.sortable(d, { items: 'li' })
  })
  await press(page, 20, 20, [20, 70])
  await page.mouse.up()
  expect(await lists(page)).toEqual(['BA', 'CD'])
})
