import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse and keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('a zone that appears when the drag starts can be dropped on', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    const on = (name: string) => () => window.log.push(name)
    const show = () =>
      pointrix.dropzone(box(300, 0), { onActivate: on('activate'), onDragEnter: on('enter'), onDrop: on('drop') })
    // Not in the same task, as when a framework renders it.
    pointrix.draggable(box(0, 0), { droppable: true, onDragStart: () => setTimeout(show) })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(100, 50, { steps: 3 })
  await expect(page.locator('.box')).toHaveCount(2)
  await page.mouse.move(350, 50, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.log)).toEqual(['activate', 'enter', 'drop'])
})

test('so can one that appears while there are others', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    pointrix.dropzone(box(0, 300))
    const show = () => pointrix.dropzone(box(300, 0), { onDrop: () => window.log.push('drop') })
    pointrix.draggable(box(0, 0), { droppable: true, onDragStart: () => setTimeout(show) })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(100, 50, { steps: 3 })
  await expect(page.locator('.box')).toHaveCount(3)
  await page.mouse.move(350, 50, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.log)).toEqual(['drop'])
})
