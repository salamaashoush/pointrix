// A component that renders while it is dragged hands over new modifiers half way.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('modifiers replaced during a drag keep their bounds', async ({ page }) => {
  await page.evaluate(() => {
    const parent = document.body.appendChild(document.createElement('div'))
    parent.style.cssText = 'position:relative;width:400px;height:300px'
    const modifiers = () => [pointrix.restrict({ bounds: 'parent' })]
    const d = pointrix.draggable(box(0, 0, '', parent), {
      modifiers: modifiers(),
      onDragMove: () => d.updateOptions({ modifiers: modifiers() }),
    })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(700, 500, { steps: 20 })
  await page.mouse.up()
  expect(await page.locator('.box').boundingBox()).toMatchObject({ x: 300, y: 200 })
})

test('auto-scroll replaced during a drag stops with it', async ({ page }) => {
  await page.evaluate(() => {
    const modifiers = () => [pointrix.autoScroll()]
    const d = pointrix.draggable(box(0, 0), {
      modifiers: modifiers(),
      onDragMove: () => d.updateOptions({ modifiers: modifiers() }),
    })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(300, page.viewportSize()!.height - 5, { steps: 8 })
  await page.waitForTimeout(200)
  await page.mouse.up()
  const at = await page.evaluate(() => scrollY)
  await page.waitForTimeout(200)
  // About 10 pixels a frame while it was held at the edge, and nothing since.
  expect(at).toBeLessThan(1000)
  expect(await page.evaluate(() => scrollY)).toBe(at)
})
