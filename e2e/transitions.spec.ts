import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.addStyleTag({ content: '#it { transition: all 0.4s, opacity 2s }' })
})

const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const edges = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('#it')!.getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom].map(Math.round)
  })

test('a dragged element with its own transitions does not trail behind the pointer', async ({ page }) => {
  await page.evaluate(() => {
    box(100, 100).id = 'it'
    pointrix.draggable('#it')
  })
  await page.mouse.move(150, 150)
  await page.mouse.down()
  await page.mouse.move(250, 200, { steps: 4 })
  await frame(page)
  expect(await edges(page)).toEqual([200, 150, 300, 250])
  await page.mouse.up()
  expect(await edges(page)).toEqual([200, 150, 300, 250])
  const { inline, computed } = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('#it')!
    return { inline: el.style.transitionProperty, computed: getComputedStyle(el).transitionProperty }
  })
  expect([inline, computed]).toEqual(['', 'all, opacity'])
})

test('momentum is not smoothed a second time', async ({ page }) => {
  await page.evaluate(() => {
    box(100, 100).id = 'it'
    window.d = pointrix.draggable('#it', { momentum: true })
  })
  await page.mouse.move(150, 150)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(150 + i * 12, 150)
    await frame(page)
  }
  await page.mouse.up()
  await page.waitForTimeout(100)
  const behind = await page.evaluate(
    () => window.d.getPosition().x + 100 - document.querySelector('#it')!.getBoundingClientRect().left,
  )
  expect(Math.abs(behind)).toBeLessThan(1)
})

test('a resized element with its own transitions keeps its edge at the pointer', async ({ page }) => {
  await page.evaluate(() => {
    box(200, 200).id = 'it'
    pointrix.resizable('#it')
  })
  await page.mouse.move(203, 250)
  await page.mouse.down()
  await page.mouse.move(143, 250, { steps: 4 })
  await frame(page)
  expect(await edges(page)).toEqual([140, 200, 300, 300])
  await page.mouse.up()
})
