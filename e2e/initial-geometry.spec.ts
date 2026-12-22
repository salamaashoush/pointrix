import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test('position and size are known before the first interaction', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  const found = await page.evaluate(() => {
    const el = box(0, 0, 'transform:translate(40px, 30px)')
    const both = pointrix.interactable(el, { drag: true, resize: true })
    const first = [both.drag.getPosition(), both.resize.getSize()]
    // A binding makes a new instance when React hides and shows a Suspense boundary.
    both.drag.setPosition(70, 80)
    both.update({ resize: true })
    both.update({ resize: true, drag: true })
    return [...first, both.drag.getPosition()]
  })
  expect(found).toEqual([
    { x: 40, y: 30 },
    { width: 100, height: 100 },
    { x: 70, y: 80 },
  ])
})
