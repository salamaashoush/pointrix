import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

// A context menu, an alert or another window can take the mouse button's release.
test('a mouse that comes back with no button pressed is not dragging', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'needs CDP to move the mouse without its release')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    window.log = []
    window.d = pointrix.draggable(box(0, 0), { onDragEnd: (e: any) => window.log.push(e.cancelled) })
  })
  const cdp = await page.context().newCDPSession(page)
  const mouse = (type: string, x: number, buttons: number, button = 'none') =>
    cdp.send('Input.dispatchMouseEvent', { type, x, y: 50, buttons, button, clickCount: 1 } as any)
  await mouse('mousePressed', 50, 1, 'left')
  await mouse('mouseMoved', 100, 1, 'left')
  await mouse('mouseMoved', 300, 0)
  await mouse('mouseMoved', 400, 0)
  expect(await page.evaluate(() => [window.d.interacting, window.log])).toEqual([false, [true]])
})
