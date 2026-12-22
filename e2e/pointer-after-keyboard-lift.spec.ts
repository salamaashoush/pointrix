import { expect, test } from '@playwright/test'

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
const mids = (page: Page, id: string) =>
  page.locator('#' + id).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2] as [number, number]
  })

test('a pointer drag of an item already lifted by keyboard', async ({ page }) => {
  await page.evaluate(() => pointrix.sortable(list('ABC')))
  await page.focus('#A')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(250)
  const [x, y] = await mids(page, 'A')
  await press(page, x, y, [x, y + 10])
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(
    await page
      .locator('li')
      .evaluateAll((e) =>
        e.map((q: any) => q.style.transform + q.style.position + q.style.zIndex + q.className).join(''),
      ),
  ).toBe('')
})
