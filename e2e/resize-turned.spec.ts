// Resizing elements that are turned or mirrored, by any side, and with the keyboard.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse and keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

/** Where points of the element are on screen, given from its centre as shares of half its size. */
const points = (page: Page, ...at: Array<[number, number]>) =>
  page.evaluate((shares) => {
    const el = window.el as HTMLElement
    return shares.map(([x, y]) => {
      const dot = document.createElement('i')
      dot.style.cssText = `position:absolute;width:0;height:0;left:${50 + x * 50}%;top:${50 + y * 50}%`
      el.append(dot)
      const r = dot.getBoundingClientRect()
      dot.remove()
      return [r.x, r.y] as [number, number]
    })
  }, at)
const size = (page: Page) => page.evaluate(() => [window.el.offsetWidth, window.el.offsetHeight])

const turns: Array<[name: string, parent: string, own: string]> = [
  ['a turned element', '', 'transform:rotate(30deg)'],
  ['an element upside down', '', 'transform:rotate(180deg)'],
  ['the rotate property', '', 'rotate:-50deg'],
  ['both, with a scale', '', 'rotate:20deg;scale:1.2;transform:rotate(25deg)'],
  ['another transform-origin', '', 'transform:rotate(40deg);transform-origin:0 0'],
  ['a mirrored element', '', 'transform:scaleX(-1)'],
  ['a turned parent', 'transform:rotate(90deg)', ''],
  ['a mirrored parent', 'transform:scaleX(-1)', 'transform:rotate(15deg)'],
]
for (const [name, parentCss, own] of turns)
  for (const [side, sx, sy] of [
    ['right', 1, 0],
    ['left', -1, 0],
    ['bottom left', -1, 1],
  ] as const)
    test(`${name}, by its ${side}`, async ({ page }) => {
      await page.evaluate(
        ([p, css]) => {
          const parent = box(250, 200, `width:300px;height:260px;background:none;${p}`)
          window.el = box(80, 80, `width:140px;height:100px;${css}`, parent)
          pointrix.resizable(window.el)
        },
        [parentCss, own],
      )
      // A little inside the edge, then out along the line from the centre.
      const [grip, centre, far, dragged] = await points(page, [sx * 0.96, sy * 0.96], [0, 0], [-sx, -sy], [sx, sy])
      const reach = Math.hypot(dragged[0] - centre[0], dragged[1] - centre[1])
      const by = [((dragged[0] - centre[0]) / reach) * 40, ((dragged[1] - centre[1]) / reach) * 40]
      await page.mouse.move(grip[0], grip[1])
      await page.mouse.down()
      await page.mouse.move(grip[0] + by[0], grip[1] + by[1], { steps: 5 })
      await page.mouse.up()
      const [stayed, moved] = await points(page, [-sx, -sy], [sx, sy])
      expect(Math.hypot(stayed[0] - far[0], stayed[1] - far[1])).toBeLessThan(1.5)
      expect(Math.hypot(moved[0] - dragged[0] - by[0], moved[1] - dragged[1] - by[1])).toBeLessThan(2.5)
      const [w, h] = await size(page)
      expect(w).toBeGreaterThan(150)
      expect(sy ? h > 105 : h === 100).toBe(true)
    })

test('the cursor points along the edge it is on', async ({ page }) => {
  await page.evaluate(() => {
    window.el = box(200, 200, 'transform:rotate(90deg)')
    pointrix.resizable(window.el)
  })
  const cursor = () => page.evaluate(() => window.el.style.cursor)
  await page.mouse.move(250, 296)
  await expect.poll(cursor).toBe('ns-resize')
  await page.mouse.move(296, 250)
  await expect.poll(cursor).toBe('ew-resize')
  await page.mouse.move(296, 296)
  await expect.poll(cursor).toBe('nwse-resize')
})

test('arrows on a handle resize, and it says the size', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    window.el = box(100, 100)
    window.el.innerHTML = '<b class="r">r</b><b class="l">l</b>'
    window.r = pointrix.resizable(window.el, {
      edges: { right: '.r', bottom: '.r', left: '.l' },
      maxWidth: 160,
      onResizeEnd: (e: any) => window.log.push([e.input, e.width, e.height]),
    })
  })
  const handle = page.getByRole('button', { name: 'r', exact: true })
  await expect(handle).toHaveAttribute('aria-roledescription', 'resize handle')
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('[aria-live]')).toHaveText('160 by 110')
  await page.locator('.l').focus()
  await page.keyboard.press('ArrowRight')
  // Up and down do nothing on a left handle, so the page gets them.
  const taken = await page.evaluate(
    () =>
      !document
        .querySelector('.l')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })),
  )
  expect(taken).toBe(false)
  expect(await page.evaluate(() => window.log)).toEqual([
    ['keyboard', 110, 100],
    ['keyboard', 110, 110],
    ['keyboard', 160, 110],
    ['keyboard', 150, 110],
  ])
  const r = (await page.locator('.box').boundingBox())!
  expect([r.x, r.width]).toEqual([110, 150])
  await page.evaluate(() => window.r.destroy())
  expect(await page.locator('.r').evaluate((el) => el.getAttributeNames())).toEqual(['class'])
})
