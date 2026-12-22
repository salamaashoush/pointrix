import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

// What is last in a scroller sets its length, so moving it away even for an instant scrolls back.
for (const [name, setup] of [
  [
    'a scrolled box',
    () => {
      const area = box(100, 100, 'width: 400px; height: 400px; overflow: auto; background: none')
      box(150, 1200, '', area).id = 'it'
      area.scrollTop = 9999
      return () => area.scrollTop
    },
  ],
  [
    'the page',
    () => {
      document.body.style.height = '100px'
      box(150, 2000).id = 'it'
      scrollTo(0, 9999)
      return () => scrollY
    },
  ],
] as const) {
  for (const kind of ['draggable', 'resizable']) {
    test(`${kind}: picking up the last element does not scroll ${name}`, async ({ page }) => {
      await page.goto('/e2e/blank.html')
      await page.waitForFunction(() => window.ready)
      await page.evaluate(`window.scrolled = (${setup})()`)
      await page.evaluate((make) => pointrix[make]('#it'), kind)
      const read = () =>
        page.evaluate(() => {
          const { x, y } = document.querySelector('#it')!.getBoundingClientRect()
          return { x, y, scrolled: window.scrolled() }
        })
      const before = await read()
      expect(before.scrolled).toBeGreaterThan(500)
      const [x, y] = kind === 'draggable' ? [before.x + 50, before.y + 50] : [before.x + 97, before.y + 50]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y, { steps: 4 })
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const after = await read()
      expect(after.scrolled).toBe(before.scrolled)
      expect(after.y).toBeCloseTo(before.y, 0)
      expect(after.x).toBeCloseTo(before.x + (kind === 'draggable' ? 40 : 0), 0)
      await page.mouse.up()
    })
  }
}
