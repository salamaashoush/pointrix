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

test('inline transforms survive', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABC')
    for (const li of ul.children) (li as HTMLElement).style.transform = 'rotate(2deg)'
    pointrix.sortable(ul)
  })
  await press(page, 20, 20, [20, 70])
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(await page.locator('li').evaluateAll((e) => e.map((q: any) => q.style.transform))).toEqual(
    Array(3).fill('rotate(2deg)'),
  )
})

test('items placed with an inline translate', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABC', 'height:300px')
    ;[...ul.children].forEach(
      (li: any, i) => (li.style.cssText = `position:absolute;top:0;width:100px;transform:translateY(${i * 50}px)`),
    )
    pointrix.sortable(ul, { updateDOM: false })
  })
  await press(page, 20, 70, [20, 125])
  await page.waitForTimeout(250)
  expect((await mids(page, 'B'))[1]).toBe(125)
  expect((await mids(page, 'C'))[1]).toBe(70)
  expect((await mids(page, 'A'))[1]).toBe(20)
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(await page.locator('li').evaluateAll((e) => e.map((q: any) => q.style.transform))).toEqual(
    [0, 50, 100].map((y) => `translateY(${y}px)`),
  )
})

test('inline z-index survives', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('ABC')
    ;(ul.children[0] as HTMLElement).style.zIndex = '3'
    pointrix.sortable(ul)
  })
  await press(page, 20, 20, [20, 70])
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(await page.locator('#A').evaluate((q: any) => q.style.zIndex)).toBe('3')
})
