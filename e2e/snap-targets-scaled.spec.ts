import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test('snap targets relative to a scaled parent are where they say', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    const parent = box(20, 20, 'width: 600px; height: 600px; scale: 0.5; transform-origin: 0 0; background: #ddd')
    box(100, 100, '', parent).id = 'it'
    const targets = [{ x: 300, y: 200 }]
    pointrix.draggable('#it', { modifiers: [pointrix.snapTargets({ targets, coordinateMode: 'parent' })] })
  })
  await page.mouse.move(95, 95)
  await page.mouse.down()
  await page.mouse.move(188, 150, { steps: 5 })
  await page.mouse.up()
  const at = await page.locator('#it').evaluate((el) => el.getBoundingClientRect().toJSON())
  expect([at.x, at.y]).toEqual([20 + 300 / 2, 20 + 200 / 2])
})
