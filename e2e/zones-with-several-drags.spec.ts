import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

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

test('two drags at once', async ({ page }) => {
  await setup(page)
  const log = await page.evaluate(async () => {
    const a = box(0, 0)
    const b = box(0, 200)
    a.id = 'a'
    b.id = 'b'
    pointrix.draggable(a, { droppable: true, threshold: 0 })
    pointrix.draggable(b, { droppable: true, threshold: 0 })
    pointrix.dropzone(box(300, 0), { ...window.on('A'), accept: '#a' })
    pointrix.dropzone(box(300, 200), { ...window.on('B'), accept: '#b' })
    const { fire } = window
    await fire(1, a, 'pointerdown', 50, 50)
    await fire(2, b, 'pointerdown', 50, 250)
    await fire(2, document, 'pointermove', 350, 50)
    await fire(1, document, 'pointermove', 350, 60)
    await fire(1, document, 'pointerup', 350, 60)
    await fire(2, document, 'pointermove', 350, 250)
    await fire(2, document, 'pointerup', 350, 250)
    return window.log
  })
  expect(log).toEqual([
    'A activate a',
    'B activate b',
    'A enter a',
    'A drop a',
    'A leave a',
    'A deactivate a',
    'B enter b',
    'B drop b',
    'B leave b',
    'B deactivate b',
  ])
})
