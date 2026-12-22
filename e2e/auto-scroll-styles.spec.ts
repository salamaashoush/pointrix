// Every step has to show, or auto-scroll takes it for the end of the scroller.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

for (const css of ['scroll-behavior: smooth', 'scroll-snap-type: y mandatory']) {
  test(`auto-scroll works in a container with ${css}`, async ({ page }) => {
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    await page.evaluate((style) => {
      const area = box(20, 50, `width: 300px; height: 300px; overflow: auto; background: #ddd; ${style}`)
      area.id = 'area'
      for (let i = 0; i < 12; i++) box(0, i * 300, 'width: 10px; height: 300px; scroll-snap-align: start', area)
      box(50, 50, '', area).id = 'it'
      pointrix.draggable('#it', { modifiers: [pointrix.autoScroll()] })
    }, css)
    await page.mouse.move(80, 120)
    await page.mouse.down()
    await page.mouse.move(80, 345, { steps: 5 })
    await page.waitForFunction(() => document.querySelector('#area')!.scrollTop > 300)
    const y = await page.evaluate(() => document.querySelector('#it')!.getBoundingClientRect().y)
    expect(Math.abs(y + 20 - 345)).toBeLessThan(1)
    await page.mouse.up()
    const style = await page.evaluate(() => document.querySelector('#area')!.getAttribute('style'))
    expect(style).toContain(css)
  })
}

test('auto-scroll goes on when a step is less than a pixel', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    const area = box(20, 50, 'width: 300px; height: 300px; overflow: auto; background: #ddd')
    area.id = 'area'
    box(0, 0, 'height: 3000px', area)
    box(50, 50, '', area).id = 'it'
    pointrix.draggable('#it', { modifiers: [pointrix.autoScroll({ speed: 0.7 })] })
  })
  await page.mouse.move(80, 120)
  await page.mouse.down()
  await page.mouse.move(80, 345, { steps: 5 })
  await page.waitForFunction(() => document.querySelector('#area')!.scrollTop > 20)
  await page.mouse.up()
})
