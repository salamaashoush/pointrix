import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

/** Throw the element down and to the right, and return where it was let go and where it came to rest. */
async function toss(page: Page) {
  const rect = () => page.locator('#it').evaluate((el) => el.getBoundingClientRect().toJSON())
  const { x, y, width, height } = await rect()
  const [px, py] = [x + width / 2, y + height / 2]
  await page.mouse.move(px, py)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(px + i * 12, py + i * 12)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
  }
  await page.mouse.up()
  await page.waitForFunction(() => window.settled)
  return { start: { x, y }, rest: await rect(), thrown: await page.evaluate(() => window.velocity) }
}
const setup = (page: Page, css: string, options: object) =>
  page.evaluate(
    ([look, given]) => {
      const parent = box(20, 20, `width: 260px; height: 260px; transform-origin: 0 0; ${look}`)
      box(20, 20, '', parent).id = 'it'
      pointrix.draggable('#it', {
        ...given,
        modifiers: [pointrix.inertia({ endSpeed: 1 })],
        onDragEnd: (e: any) => (window.velocity = [e.velocityX, e.velocityY]),
        onDragSettle: () => (window.settled = true),
      })
    },
    [css, options] as const,
  )

test('inertia does not leave a locked axis', async ({ page }) => {
  await setup(page, '', { axis: 'x' })
  const { start, rest } = await toss(page)
  expect(rest.x).toBeGreaterThan(start.x + 120)
  expect(rest.y).toBe(start.y)
})

test('inertia does not leave the bounds', async ({ page }) => {
  await setup(page, '', { bounds: { right: 262, bottom: 262 } })
  const { rest } = await toss(page)
  expect([rest.right, rest.bottom]).toEqual([262, 262])
})

test('inertia glides as far in a scaled parent as anywhere else', async ({ page }) => {
  await setup(page, 'scale: 0.5', {})
  const { start, rest, thrown } = await toss(page)
  expect(Math.abs(rest.x - start.x - 120 - thrown[0] / 10)).toBeLessThan(1)
  expect(Math.abs(rest.y - start.y - 120 - thrown[1] / 10)).toBeLessThan(1)
})
