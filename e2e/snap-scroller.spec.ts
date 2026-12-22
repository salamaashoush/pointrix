import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test('a scroller snapped to an element lets it be dragged away', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    const area = box(20, 50, 'width: 340px; height: 300px; overflow: auto; scroll-snap-type: y mandatory')
    area.id = 'area'
    for (let i = 0; i < 6; i++) box(0, i * 300, 'width: 300px; height: 300px; scroll-snap-align: start', area)
    area.children[2].id = 'it'
    area.scrollTop = 600
    pointrix.draggable('#it')
  })
  const top = () => page.locator('#it').evaluate((el) => el.getBoundingClientRect().top)
  expect(await top()).toBe(50)
  await page.mouse.move(100, 200)
  await page.mouse.down()
  await page.mouse.move(100, 270, { steps: 5 })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  expect(await top()).toBeCloseTo(120, 0)
  await page.mouse.up()
  expect(await page.evaluate(() => document.querySelector<HTMLElement>('#area')!.style.scrollSnapType)).toBe(
    'y mandatory',
  )
})
