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

test('grid of a right to left group takes items on the right side', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('A', 'position:absolute;top:200px;width:60px'), { group: 'g', axis: 'xy' })
    const ul = list('CD', 'position:absolute;width:300px;height:100px;display:flex;direction:rtl')
    for (const li of ul.children) (li as HTMLElement).style.width = '60px'
    pointrix.sortable(ul, { group: 'g', axis: 'xy' })
  })
  // C is at 240-300, D at 180-240: just left of D is the end.
  await press(page, 30, 220, [150, 20])
  await page.mouse.up()
  expect(await lists(page)).toEqual(['', 'CDA'])
})

test('keyboard goes with the reading direction in a target list too', async ({ page }) => {
  await page.evaluate(() => {
    for (const [l, y] of [
      ['AB', 0],
      ['CDE', 100],
    ] as const) {
      const ul = list(l, `position:absolute;top:${y}px;width:300px;height:50px;display:flex;direction:rtl`)
      for (const li of ul.children) (li as HTMLElement).style.width = '60px'
      pointrix.sortable(ul, { group: 'g', axis: 'x' })
    }
  })
  await page.focus('#A')
  for (const k of ['Space', 'ArrowDown', 'ArrowLeft', 'Space']) await page.keyboard.press(k)
  expect(await lists(page)).toEqual(['B', 'CADE'])
})

test('arrows in a right to left grid go the way they point', async ({ page }) => {
  await page.evaluate(() =>
    pointrix.sortable(list('ABCD', 'display:grid;direction:rtl;grid-template-columns:repeat(4,60px)'), { axis: 'xy' }),
  )
  await page.focus('#B')
  for (const k of ['Space', 'ArrowLeft', 'Space']) await page.keyboard.press(k)
  expect(await lists(page)).toEqual(['ACBD'])
})
