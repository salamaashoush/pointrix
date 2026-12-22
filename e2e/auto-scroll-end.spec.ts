import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    const area = box(20, 50, 'width: 300px; height: 300px; overflow: auto; background: #ddd')
    area.id = 'area'
    window.content = box(0, 0, 'width: 100%; height: 900px; background: none', area)
    box(20, 450, '', window.content).id = 'it'
    area.scrollTop = 400
    pointrix.draggable('#it', { modifiers: [pointrix.autoScroll({ speed: 20 })] })
  })
  await page.mouse.move(80, 120)
  await page.mouse.down()
  await page.mouse.move(80, 345, { steps: 5 })
})

const scrolled = '(() => document.querySelector("#area").scrollTop)()'

test('auto-scroll stops where the content ends', async ({ page }) => {
  await page.waitForTimeout(900)
  expect(await page.evaluate(scrolled)).toBe(600)
})

test('auto-scroll goes on when content is added on the way', async ({ page }) => {
  await page.evaluate(() => (window.content.style.height = '1500px'))
  await page.waitForTimeout(1500)
  expect(await page.evaluate(scrolled)).toBe(1200)
})
