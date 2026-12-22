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

test('picking an item up again right after a transfer', async ({ page }) => {
  await page.evaluate(() => {
    for (const [l, x] of [
      ['AB', 0],
      ['CD', 300],
    ] as const)
      pointrix.sortable(list(l, `position:absolute;left:${x}px;width:100px;height:200px`), {
        group: 'g',
        animationDuration: 600,
      })
  })
  await press(page, 20, 20, [320, 60])
  await page.mouse.up()
  await page.waitForTimeout(60)
  const [x, y] = await mids(page, 'A')
  await press(page, x, y, [x, y + 100])
  await page.waitForTimeout(900)
  const [, y2] = await mids(page, 'A')
  // It went to the last place, at 100, and was then taken 100 down.
  expect(Math.round(y2)).toBe(200)
  expect(await page.locator('#A').evaluate((e: any) => e.style.zIndex)).toBe('9999')
  await page.mouse.up()
  await page.waitForTimeout(700)
  expect(await page.locator('#A').evaluate((e: any) => e.style.zIndex + e.style.position)).toBe('')
})
