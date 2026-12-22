import { expect, test } from '@playwright/test'

declare const window: any

for (const [name, setup, size] of [
  ['snapSize', () => [pointrix.snapSize({ width: 30, height: 30 })], 150],
  ['restrictSize', () => [pointrix.restrictSize({ max: { width: 120, height: 120 } })], 120],
  [
    'snapSize, then restrictEdges',
    () => [pointrix.snapSize({ width: 30, height: 30 }), pointrix.restrictEdges({ outer: { left: -40, top: -40 } })],
    140,
  ],
  [
    'a modifier of your own',
    () => [
      { name: 'even', modify: (c: any) => (c.size.width = c.size.height = 2 * Math.round(c.size.width / 2) + 10) },
    ],
    158,
  ],
] as const) {
  test(`${name}: resizing from the top left keeps the bottom right corner`, async ({ page }) => {
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    await page.evaluate(`pointrix.resizable(box(200, 200), { modifiers: (${setup})() }); 0`)
    await page.mouse.move(203, 203)
    await page.mouse.down()
    await page.mouse.move(155, 155, { steps: 5 })
    await page.mouse.up()
    const r = await page.locator('.box').evaluate((el) => el.getBoundingClientRect().toJSON())
    expect([r.width, r.height, r.right, r.bottom]).toEqual([size, size, 300, 300])
  })
}
