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

test('nested lists of one group: inner one wins, own item is no target', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluate(() => {
    const outer = list('AB', 'width:300px')
    const inner = list('CDE', 'width:200px')
    const b = outer.children[1] as HTMLElement
    b.style.height = '200px'
    b.append(inner)
    window.inner = inner
    pointrix.sortable(outer, { group: 'g' })
    pointrix.sortable(inner, { group: 'g' })
  })
  const [x, y] = await mids(page, 'C')
  await press(page, x, y, [x, y + 50])
  await page.mouse.up()
  expect(await page.evaluate(() => [...window.inner.children].map((c: any) => c.id).join(''))).toBe('DCE')
  await page.waitForTimeout(250)
  await press(page, 250, 200, [250, 160])
  await page.mouse.up()
  expect(errors).toEqual([])
  await page.waitForTimeout(250)
  await press(page, 250, 20, [150, 80])
  await page.mouse.up()
  expect(await page.evaluate(() => [...window.inner.children].map((c: any) => c.id).join(''))).toContain('A')
})
