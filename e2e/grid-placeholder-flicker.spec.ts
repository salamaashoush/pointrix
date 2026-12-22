import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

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
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

test('the place in a grid of the group is steady under a resting pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.evaluate(() => {
    const from = list('AB', 'position:absolute;left:40px;top:40px;width:50px')
    pointrix.sortable(from, { group: 'g', axis: 'xy' })
    const ul = list('CDEFGH', 'position:absolute;left:340px;top:40px;width:220px;display:flex;flex-wrap:wrap')
    for (const li of [...from.children, ...ul.children]) (li as HTMLElement).style.cssText = 'width:50px;height:50px'
    pointrix.sortable(ul, { group: 'g', axis: 'xy' })
  })
  await press(page, 65, 115, [504, 106])
  const places = new Set<number>()
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(504 + (i % 2) * 0.5, 106)
    await frame(page)
    places.add(
      await page.evaluate(() => {
        const p = document.querySelector('.sortable-placeholder')!
        return [...p.parentElement!.children].indexOf(p)
      }),
    )
  }
  expect(places.size).toBe(1)
  await page.mouse.up()
})
