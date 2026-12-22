import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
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

test('cancelling in onDragStart leaves no zone active', async ({ page }) => {
  const active = await page.evaluate(async () => {
    const z = pointrix.dropzone(box(300, 0))
    const el = box(0, 0)
    const d = pointrix.draggable(el, { droppable: true, threshold: 0, onDragStart: () => d.cancel() })
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, buttons: 1, bubbles: true, cancelable: true }))
    document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }))
    return z.isActive
  })
  expect(active).toBe(false)
})

test('droppable switched off mid-drag leaves no zone active', async ({ page }) => {
  await page.evaluate(() => {
    window.z = pointrix.dropzone(box(300, 0))
    window.d = pointrix.draggable(box(0, 0), { droppable: true })
  })
  await press(page, 50, 50, [100, 50])
  await page.evaluate(() => window.d.updateOptions({ droppable: false }))
  await page.mouse.up()
  expect(await page.evaluate(() => window.z.isActive)).toBe(false)
})
