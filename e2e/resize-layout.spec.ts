import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

for (const [name, outer, inner] of [
  ['in a right-to-left page', 'direction: rtl', 'position: static'],
  ['centred by margins', '', 'position: static; margin: 100px auto'],
  ['held by its right and bottom', '', 'left: auto; top: auto; right: 100px; bottom: 100px'],
  ['centred by flexbox', 'display: flex; align-items: center; justify-content: center', 'position: static'],
] as const) {
  test(`an element ${name} follows the pointer with one edge and keeps the other`, async ({ page }) => {
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    await page.evaluate(
      ([around, own]) => {
        const parent = box(20, 100, `width: 340px; height: 340px; background: #ddd; ${around}`)
        box(0, 0, own, parent).id = 'it'
        pointrix.resizable('#it')
      },
      [outer, inner],
    )
    const edges = () =>
      page.evaluate(() => {
        const r = document.querySelector('#it')!.getBoundingClientRect()
        return [r.left, r.top, r.right, r.bottom]
      })
    for (const [side, dx, dy] of [
      ['end', 41, 33],
      ['start', -40, -30],
    ] as const) {
      const [left, top, right, bottom] = await edges()
      const end = side === 'end'
      const x = end ? right - 3 : left + 3
      const y = end ? bottom - 3 : top + 3
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 5 })
      await page.mouse.up()
      const want = end ? [left, top, right + dx, bottom + dy] : [left + dx, top + dy, right, bottom]
      for (const [i, at] of (await edges()).entries()) expect(Math.abs(at - want[i])).toBeLessThanOrEqual(1)
    }
  })
}
