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

test('options changed mid-drag', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABC')
    for (const li of ul.children) li.innerHTML = '<b>h</b>'
    window.s = pointrix.sortable(ul)
  })
  await press(page, 20, 20, [20, 70])
  await page.evaluate(() => window.s.updateOptions({ dragClass: 'other', handle: 'b' }))
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(await page.locator('li').evaluateAll((e) => e.map((q: any) => q.className + q.style.cursor))).toEqual([
    '',
    '',
    '',
  ])
})
