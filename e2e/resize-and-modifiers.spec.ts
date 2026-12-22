// Resize handles, momentum, and modifiers that work things out themselves.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse and keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => (window.log = []))
})

const log = (page: Page) => page.evaluate(() => window.log)
const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
async function press(page: Page, x: number, y: number, ...path: Array<[number, number]>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [px, py] of path) {
    await page.mouse.move(px, py, { steps: 6 })
    await frames(page)
  }
  await frames(page)
}

const size = (page: Page) =>
  page
    .locator('.box')
    .first()
    .evaluate((el: HTMLElement) => [el.offsetWidth, el.offsetHeight])

test('your own elements are the handles, and the border is not', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    el.innerHTML = '<i class="grip" style="position:absolute;left:40px;top:40px;width:20px;height:20px"></i>'
    pointrix.resizable(el, { edges: { right: '.grip', bottom: el.firstElementChild } })
  })
  await press(page, 97, 50, [150, 50])
  await page.mouse.up()
  expect(await size(page)).toEqual([100, 100])
  await press(page, 50, 50, [90, 80])
  await page.mouse.up()
  expect(await size(page)).toEqual([140, 130])
})

test('momentum carries a resize on, up to the limit', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.resizable(box(0, 0), {
      momentum: true,
      maxWidth: 240,
      onResizeEnd: (e: any) => window.log.push(Math.round(e.width)),
      onResizeSettle: (s: any) => window.log.push(s.width),
    })
  })
  await page.mouse.move(97, 50)
  await page.mouse.down()
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(97 + i * 15, 50)
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await page.mouse.up()
  await expect.poll(async () => (await log(page)).length, { timeout: 6000 }).toBe(2)
  const [released, rest] = await log(page)
  expect(released).toBe(190)
  expect(rest).toBe(240)
})

test('render shows the size itself', async ({ page }) => {
  await page.evaluate(() => pointrix.resizable(box(0, 0), { render: (r: any) => (window.at = r) }))
  for (const by of [40, 80]) {
    await press(page, 97, 50, [137, 50])
    await page.mouse.up()
    expect(await page.evaluate(() => window.at)).toEqual({ x: 0, y: 0, width: 100 + by, height: 100 })
  }
  expect(await size(page)).toEqual([100, 100])
})

test('atEnd snaps only where it is let go', async ({ page }) => {
  await page.evaluate(() => {
    window.d = pointrix.draggable(box(0, 0), { modifiers: [pointrix.atEnd(pointrix.snapGrid({ x: 50, y: 50 }))] })
    pointrix.resizable(box(0, 300), { modifiers: [pointrix.atEnd(pointrix.snapSize({ width: 50 }))] })
  })
  await press(page, 50, 50, [118, 50])
  expect(await page.evaluate(() => window.d.getPosition().x)).toBe(68)
  await page.mouse.up()
  expect(await page.evaluate(() => window.d.getPosition().x)).toBe(50)
  await press(page, 97, 350, [135, 350])
  await page.mouse.up()
  expect(
    await page
      .locator('.box')
      .nth(1)
      .evaluate((el: HTMLElement) => el.offsetWidth),
  ).toBe(150)
})

test('targets and bounds can be functions', async ({ page }) => {
  await page.evaluate(() => {
    window.wall = 200
    window.d = pointrix.draggable(box(0, 0), {
      modifiers: [
        pointrix.snapTargets({ targets: [(x: number) => ({ x: Math.round(x / 30) * 30 })] }),
        pointrix.restrict({ bounds: () => ({ right: window.wall }) }),
      ],
    })
  })
  const x = () => page.evaluate(() => window.d.getPosition().x)
  await press(page, 50, 50, [118, 50])
  expect(await x()).toBe(60)
  await page.mouse.move(400, 50, { steps: 3 })
  await expect.poll(x).toBe(200)
  await page.evaluate(() => (window.wall = 90))
  await page.mouse.move(401, 50)
  await expect.poll(x).toBe(90)
})

test('the window holds an element wherever the page has scrolled to', async ({ page }) => {
  await page.evaluate(() => {
    scrollTo(0, 500)
    pointrix.draggable(box(100, 600), { modifiers: [pointrix.restrict({ bounds: 'window' })] })
  })
  const top = async () => Math.abs(Math.round((await page.locator('.box').boundingBox())!.y))
  await press(page, 150, 150, [150, 5])
  expect(await top()).toBe(0)
  await page.evaluate(() => scrollTo(0, 700))
  await page.mouse.move(152, 5, { steps: 2 })
  await expect.poll(top).toBe(0)
  await page.mouse.up()
})

test('an edge can be kept inside the parent', async ({ page }) => {
  await page.evaluate(() => {
    const parent = box(0, 0, 'width:250px;height:250px')
    pointrix.resizable(box(20, 20, '', parent), { modifiers: [pointrix.restrictEdges({ outer: 'parent' })] })
  })
  await press(page, 117, 70, [400, 70])
  await page.mouse.up()
  const r = (await page.locator('.box').nth(1).boundingBox())!
  expect(r.x + r.width).toBe(250)
})
