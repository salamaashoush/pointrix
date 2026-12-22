import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const window: any

test('an SVG shape placed by its transform attribute does not jump when dragged', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<svg viewBox="0 0 200 200" style="position: absolute; left: 0; top: 0; width: 300px; height: 300px">
        <rect id="it" width="40" height="20" transform="translate(60 50) rotate(30)" />
      </svg>`,
    )
    pointrix.draggable('#it')
  })
  const read = () => page.locator('#it').evaluate((el) => el.getBoundingClientRect().toJSON())
  const start = await read()
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 + 60, start.y + start.height / 2 + 45, { steps: 5 })
  await page.mouse.up()
  const end = await read()
  expect(end.x).toBeCloseTo(start.x + 60, 0)
  expect(end.y).toBeCloseTo(start.y + 45, 0)
  expect(end.width).toBeCloseTo(start.width, 0)
})
