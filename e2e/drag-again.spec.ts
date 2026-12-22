import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

for (const [name, css, parent] of [
  ['with a perspective of its own', 'transform: perspective(400px) rotateY(40deg)', ''],
  ['inside CSS zoom', '', 'zoom: 1.5'],
  ['inside CSS zoom, without currentCSSZoom', '', 'zoom: 1.5'],
] as const) {
  test(`an element ${name} does not jump or bend when dragged again`, async ({ page }) => {
    if (name.includes('without'))
      await page.addInitScript(() => delete (Element.prototype as { currentCSSZoom?: number }).currentCSSZoom)
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    await page.evaluate(
      ([own, around]) => {
        box(20, 50, own, box(0, 0, around)).id = 'it'
        pointrix.draggable('#it')
      },
      [css, parent],
    )
    const read = () => page.locator('#it').evaluate((el) => el.getBoundingClientRect().toJSON())
    const start = await read()
    let x = start.x + start.width / 2
    let y = start.y + start.height / 2
    for (let i = 1; i <= 3; i++) {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move((x += 50), (y += 40), { steps: 4 })
      await page.mouse.up()
      const now = await read()
      expect(Math.abs(now.x - start.x - 50 * i)).toBeLessThan(1)
      expect(Math.abs(now.y - start.y - 40 * i)).toBeLessThan(1)
      expect(Math.abs(now.width - start.width)).toBeLessThan(1)
    }
  })
}
