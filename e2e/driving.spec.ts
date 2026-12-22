// What starts, drives and shows an interaction.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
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

test('events carry the keys and the pointer of the moment', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.draggable(box(0, 0), {
      onDragMove: ({ originalEvent: e }: any) => (window.log = [e.shiftKey, e.pointerType]),
    })
  })
  await press(page, 50, 50, [100, 50])
  expect(await log(page)).toEqual([false, 'mouse'])
  await page.keyboard.down('Shift')
  await page.mouse.move(200, 50, { steps: 3 })
  await expect.poll(() => log(page)).toEqual([true, 'mouse'])
})

test('no menu opens over a drag', async ({ page }) => {
  await page.evaluate(() => pointrix.draggable(box(0, 0)))
  const blocked = () =>
    page.evaluate(
      () =>
        !document
          .querySelector('.box')!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    )
  expect(await blocked()).toBe(false)
  await press(page, 50, 50, [100, 50])
  expect(await blocked()).toBe(true)
  await page.mouse.up()
  await page.waitForTimeout(80)
  expect(await blocked()).toBe(false)
})

test('startAxis leaves the other direction to the list around it', async ({ page }) => {
  await page.evaluate(() => {
    const el = list('ABC', 'width:300px')
    pointrix.sortable(el, { onSortEnd: () => window.log.push('sorted') })
    for (const row of el.children)
      pointrix.draggable(row, { startAxis: 'x', axis: 'x', onDragStart: () => window.log.push('swiped') })
  })
  await press(page, 50, 20, [120, 22])
  await page.mouse.up()
  expect(await log(page)).toEqual(['swiped'])
  await press(page, 150, 60, [152, 110])
  await page.mouse.up()
  expect(await log(page)).toEqual(['swiped', 'sorted'])
  expect(await page.locator('li').evaluateAll((els) => els.map((e) => e.id).join(''))).toBe('ACB')
})

test('render shows the position itself, momentum included', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    window.d = pointrix.draggable(el, {
      momentum: true,
      render: (p: any) => (window.at = p),
      onDragSettle: () => window.log.push('rest'),
    })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(50 + i * 15, 50)
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  const held = await page.evaluate(() => window.at)
  expect(held).toEqual({ x: 120, y: 0 })
  await page.mouse.up()
  await expect.poll(() => log(page), { timeout: 6000 }).toEqual(['rest'])
  const [at, own, style] = await page.evaluate(() => [
    window.at,
    window.d.getPosition(),
    document.querySelector<HTMLElement>('.box')!.style.transform,
  ])
  expect(at.x).toBeGreaterThan(130)
  expect(own).toEqual(at)
  expect(style).toBe('')
})

test('render follows the page when it scrolls', async ({ page }) => {
  await page.evaluate(() => pointrix.draggable(box(0, 100), { render: (p: any) => (window.at = p) }))
  await press(page, 50, 150, [60, 150])
  await page.evaluate(() => scrollBy(0, 70))
  await expect.poll(() => page.evaluate(() => window.at)).toEqual({ x: 10, y: 70 })
})

test('anything can drive it with grab, moveBy and release', async ({ page }) => {
  const got = await page.evaluate(() => {
    pointrix.dropzone(box(200, 0), { onDrop: () => window.log.push('drop') })
    const d = pointrix.draggable(box(0, 0), { droppable: true, onDragEnd: (e: any) => window.log.push(e.input) })
    const first = d.grab()
    const again = d.grab()
    d.moveBy(120, 0)
    d.moveBy(80, 0)
    d.release()
    d.grab()
    d.moveBy(50, 50)
    d.cancel(true)
    const r = pointrix.resizable(box(0, 300))
    r.grab()
    r.moveBy(40, 20)
    r.release()
    return [first, again, d.getPosition(), r.getSize()]
  })
  expect(got).toEqual([true, false, { x: 200, y: 0 }, { width: 140, height: 120 }])
  expect((await log(page)).slice(0, 2)).toEqual(['drop', 'keyboard'])
})

test('reflow runs the modifiers where the element is, without a word', async ({ page }) => {
  const got = await page.evaluate(() => {
    const parent = box(0, 0, 'width:400px;height:200px')
    const d = pointrix.draggable(box(0, 0, '', parent), { modifiers: [pointrix.restrict({ bounds: 'parent' })] })
    d.setPosition(300, 0)
    parent.style.width = '200px'
    d.reflow()
    return [d.getPosition(), document.querySelector('[aria-live]')?.textContent ?? '']
  })
  expect(got).toEqual([{ x: 100, y: 0 }, ''])
})

test('a monitor hears of everything on the page', async ({ page }) => {
  await page.evaluate(() => {
    const say = (what: string) => (_: any, i: any) =>
      window.log.push(`${what} ${i.constructor === pointrix.Draggable ? 'drag' : 'sort'}`)
    window.stop = pointrix.monitor({
      onStart: say('start'),
      onEnd: say('end'),
      onOver: (z: any) => window.log.push(z?.id ?? null),
    })
    const z = box(300, 0)
    z.id = 'z'
    pointrix.dropzone(z)
    pointrix.draggable(box(0, 200), { droppable: true })
    pointrix.sortable(list('AB', 'width:100px'))
  })
  await press(page, 50, 250, [350, 50])
  await page.mouse.up()
  await page.locator('#A').focus()
  for (const key of ['Space', 'ArrowDown', 'Space']) await page.keyboard.press(key)
  const all = ['start drag', 'z', null, 'end drag', 'start sort', 'end sort']
  expect(await log(page)).toEqual(all)
  await page.evaluate(() => window.stop())
  await press(page, 50, 60, [50, 10])
  await page.mouse.up()
  expect(await log(page)).toEqual(all)
})

test('interactAll finds elements that come later, and lets go of those that leave', async ({ page }) => {
  await page.evaluate(() => (window.all = pointrix.interactAll('.card', { drag: true })))
  await page.evaluate(() => {
    box(0, 0).classList.add('card')
    box(0, 200).classList.add('late')
  })
  await press(page, 50, 50, [250, 50])
  await page.mouse.up()
  expect((await page.locator('.card').boundingBox())!.x).toBe(200)
  await page.evaluate(() => document.querySelector('.late')!.classList.add('card'))
  await press(page, 50, 250, [250, 250])
  await page.mouse.up()
  expect((await page.locator('.late').boundingBox())!.x).toBe(200)
  await page.evaluate(() => document.querySelector('.late')!.remove())
  await expect.poll(() => page.evaluate(() => window.all.instances.length)).toBe(1)
})

test('onHold repeats, and a swipe has a direction', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.draggable(box(0, 0), {
      holdDuration: 50,
      holdRepeat: 40,
      onHold: () => window.log.push('hold'),
      onDragEnd: (e: any) => (window.swipe = pointrix.swipeOf(e, 200)),
    })
  })
  await press(page, 50, 50)
  await expect.poll(async () => (await log(page)).length).toBeGreaterThan(2)
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(50, 50 + i * 20)
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await page.mouse.up()
  expect(await page.evaluate(() => window.swipe.direction)).toBe('down')
})
