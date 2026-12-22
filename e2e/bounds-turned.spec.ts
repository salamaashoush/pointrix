import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

for (const css of ['scale: -1 1', 'rotate: 90deg', 'rotate: 180deg', 'rotate: -90deg; scale: 0.5']) {
  test(`bounds hold in a parent with ${css}`, async ({ page }) => {
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    await page.evaluate((turn) => {
      const parent = box(30, 150, `width: 300px; height: 300px; background: #ddd; ${turn}`)
      box(30, 120, '', parent).id = 'it'
      pointrix.draggable('#it', { bounds: 'parent' })
    }, css)
    const rects = () =>
      page.evaluate(() => {
        const el = document.querySelector('#it')!
        return [el, el.parentElement!].map((e) => e.getBoundingClientRect().toJSON())
      })
    for (const side of ['left', 'top', 'right', 'bottom'] as const) {
      const [it, parent] = await rects()
      const x = it.x + it.width / 2
      const y = it.y + it.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      // Just past the edge, so the pointer stays in the window.
      const by = parent[side] - it[side] + (side === 'left' || side === 'top' ? -10 : 10)
      const across = side === 'left' || side === 'right'
      await page.mouse.move(x + (across ? by : 0), y + (across ? 0 : by), { steps: 5 })
      await page.mouse.up()
      expect((await rects())[0][side]).toBeCloseTo(parent[side], 0)
    }
  })
}

test('one-sided bounds hold in a mirrored parent', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    const parent = box(0, 0, 'width: 380px; height: 300px; scale: -1 1')
    box(100, 100, '', parent).id = 'it'
    pointrix.draggable('#it', { bounds: { right: 340 } })
  })
  await page.mouse.move(230, 150)
  await page.mouse.down()
  await page.mouse.move(330, 170, { steps: 5 })
  await page.mouse.up()
  const r = await page.locator('#it').evaluate((el) => el.getBoundingClientRect().toJSON())
  expect([r.right, r.top]).toEqual([340, 120])
})
