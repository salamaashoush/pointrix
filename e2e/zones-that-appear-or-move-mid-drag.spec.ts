import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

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

const setup = (page: Page) =>
  page.evaluate(() => {
    window.log = []
    window.fire = (id: number, el: EventTarget, type: string, x: number, y: number) => {
      el.dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: y,
          pointerId: id,
          buttons: 1,
          bubbles: true,
          cancelable: true,
        }),
      )
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }
    window.on = (n: string) => ({
      onActivate: (e: any) => window.log.push(`${n} activate ${e.draggable.id}`),
      onDeactivate: (e: any) => window.log.push(`${n} deactivate ${e.draggable.id}`),
      onDragEnter: (e: any) => window.log.push(`${n} enter ${e.draggable.id}`),
      onDragLeave: (e: any) => window.log.push(`${n} leave ${e.draggable.id}`),
      onDrop: (e: any) => window.log.push(`${n} drop ${e.draggable.id}`),
    })
  })

test('a zone created mid-drag takes the drop', async ({ page }) => {
  await setup(page)
  await page.evaluate(() => pointrix.draggable(box(0, 0), { droppable: true }))
  await page.evaluate(() => pointrix.dropzone(box(500, 0)))
  await press(page, 50, 50, [100, 50])
  await page.evaluate(() => (window.z = pointrix.dropzone(box(300, 0), window.on('Z'))))
  await page.mouse.move(350, 50, { steps: 4 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.log.join())).toContain('drop')
})

test('a tray that slides in once a drag starts takes the drop', async ({ page }) => {
  await setup(page)
  await page.addStyleTag({ content: '.tray{transition:height 100ms} .tray.on{height:200px !important}' })
  await page.evaluate(() => {
    pointrix.draggable(box(0, 0), { droppable: true })
    const t = box(300, 0, 'height:0')
    t.classList.add('tray')
    pointrix.dropzone(t, { ...window.on('Z'), activeClass: 'on' })
  })
  await press(page, 50, 50, [100, 50])
  await page.waitForTimeout(200)
  await page.mouse.move(350, 100, { steps: 4 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.log.join())).toContain('drop')
})
