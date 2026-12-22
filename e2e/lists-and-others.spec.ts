// Lists together with zones, draggables and other scrollers.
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

const order = (page: Page, i = 0) =>
  page
    .locator('ul')
    .nth(i)
    .evaluate((ul) => Array.from(ul.children, (c) => c.id || c.className || c.textContent).join())

test('an item can be dropped on a zone, and the order stays', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('ABC', 'width:200px'), {
      droppable: true,
      data: (el: HTMLElement) => el.id,
      onSort: (e: any) => window.log.push(`sort ${e.newIndex}`),
      onSortEnd: (e: any) => window.log.push(`end ${e.oldIndex} ${e.newIndex}`),
      onSortCancel: () => window.log.push('cancel'),
    })
    pointrix.dropzone(box(400, 200), { onDrop: (e: any) => (window.log.push(`bin ${e.data}`), e.draggable.remove()) })
  })
  await press(page, 50, 20, [450, 250])
  await page.mouse.up()
  expect((await log(page)).slice(-2)).toEqual(['end 0 0', 'bin A'])
  expect(await order(page)).toBe('B,C')
})

test('a zone around the list does not stop the sorting', async ({ page }) => {
  await page.evaluate(() => {
    const around = box(0, 0, 'width:300px;height:400px')
    around.append(list('ABC', 'width:200px'))
    pointrix.dropzone(around, { onDrop: () => window.log.push('zone') })
    pointrix.sortable(document.querySelector('ul'), { droppable: true })
  })
  await press(page, 50, 20, [50, 110])
  await page.mouse.up()
  expect(await order(page)).toBe('B,C,A')
  expect(await log(page)).toEqual([])
})

test('a draggable is copied into a list, at the place it is over', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('ABC', 'width:200px'), {
      group: 'g',
      onAdd: (e: any) => window.log.push([e.from, e.source.id, e.data, e.newIndex]),
      onSortEnd: (e: any) => window.log.push(e.items.length),
    })
    const el = box(400, 0, 'width:80px;height:40px')
    el.id = 'tool'
    el.textContent = 'new'
    pointrix.draggable(el, { into: pointrix.lists('g'), data: 7 })
  })
  await press(page, 440, 20, [100, 70])
  await expect(page.locator('ul .sortable-placeholder')).toHaveCount(1)
  await page.mouse.up()
  expect(await log(page)).toEqual([[null, 'tool', 7, 2], 4])
  await expect(page.locator('ul .sortable-placeholder')).toHaveCount(0)
  expect(await order(page)).toBe('A,B,box,C')
  expect((await page.locator('#tool').boundingBox())!.x).toBe(400)
  const item = page.locator('ul .box')
  await expect(item).toHaveAttribute('role', 'option')
  await expect(item).toHaveAttribute('aria-posinset', '3')
})

test('a list can refuse, and Escape leaves nothing behind', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('AB', 'width:200px'), {
      group: 'g',
      accept: (_: any, from: any, data: any) => !from && data === 'ok',
    })
    pointrix.sortable(list('CD', 'width:200px;margin-top:100px'), { group: 'g' })
    pointrix.draggable(box(400, 0), { into: pointrix.lists('g'), data: 'no' })
  })
  await press(page, 450, 50, [100, 30])
  await expect(page.locator('.sortable-placeholder')).toHaveCount(0)
  await page.mouse.move(100, 200, { steps: 4 })
  await expect(page.locator('.sortable-placeholder')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.sortable-placeholder')).toHaveCount(0)
  await page.mouse.up()
  await press(page, 50, 200, [50, 30])
  await page.mouse.up()
  expect([await order(page), await order(page, 1)]).toEqual(['A,B', 'C,D'])
})

test('another list scrolls while an item is held at its edge', async ({ page }) => {
  await page.evaluate(() => {
    const css = 'position:absolute;top:0;width:200px;height:200px;overflow:auto;'
    pointrix.sortable(list('AB', css), { group: 'g' })
    const far = list('abcdefghijklmnopqrstuvwxyz', `${css}left:300px`)
    pointrix.sortable(far, { group: 'g' })
    window.far = far
  })
  await press(page, 50, 20, [400, 100], [400, 190])
  await expect.poll(() => page.evaluate(() => window.far.scrollTop)).toBeGreaterThan(150)
  // What it is over changes with the scrolling, though the pointer rests.
  const at = () =>
    page
      .locator('ul')
      .nth(1)
      .evaluate((ul) => [...ul.children].findIndex((c) => c.className.includes('placeholder')))
  expect(await at()).toBeGreaterThan(6)
  await page.mouse.up()
  expect((await order(page, 1)).split(',').indexOf('A')).toBeGreaterThan(6)
})

test('so does a box under a plain draggable', async ({ page }) => {
  await page.evaluate(() => {
    window.sc = box(300, 0, 'width:200px;height:200px;overflow:auto')
    box(0, 0, 'height:2000px', window.sc)
    pointrix.draggable(box(0, 0), { modifiers: [pointrix.autoScroll()] })
  })
  await press(page, 50, 50, [400, 100], [400, 190])
  await expect.poll(() => page.evaluate(() => window.sc.scrollTop)).toBeGreaterThan(100)
  await page.mouse.up()
})

test('swapping trades two places and leaves the rest', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('ABCD', 'width:200px'), {
      swap: true,
      onSortEnd: (e: any) => window.log.push(e.items.map((i: any) => i.id).join('')),
    })
  })
  await press(page, 50, 20, [50, 100])
  await page.waitForTimeout(250)
  expect((await page.locator('#C').boundingBox())!.y).toBe(0)
  expect((await page.locator('#B').boundingBox())!.y).toBe(40)
  await page.mouse.up()
  expect(await order(page)).toBe('C,B,A,D')
  await page.locator('#B').focus()
  for (const key of ['Space', 'ArrowUp', 'Space']) await page.keyboard.press(key)
  expect(await order(page)).toBe('B,C,A,D')
  await page.locator('#A').focus()
  for (const key of ['Space', 'ArrowDown', 'Space']) await page.keyboard.press(key)
  expect(await log(page)).toEqual(['CBAD', 'BCAD', 'BCDA'])
  expect(await order(page)).toBe('B,C,D,A')
})

test('modifiers hold an item, the start is told, and other keys work', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.sortable(list('ABC', 'width:200px'), {
      group: 'g',
      modifiers: [pointrix.restrict({ bounds: 'parent' })],
      keyboard: { keys: { x: 'toggle', j: 'down', q: 'cancel' } },
      onSortStart: (e: any) => window.log.push(`${e.item.id}${e.index}${e.items.length}`),
    })
  })
  await press(page, 50, 20, [500, 500])
  const r = (await page.locator('#A').boundingBox())!
  expect([r.x, r.y]).toEqual([0, 80])
  await page.mouse.up()
  await page.waitForTimeout(250)
  await page.locator('#B').focus()
  for (const key of ['x', 'j', 'q', 'x', 'j', 'x']) await page.keyboard.press(key)
  expect(await order(page)).toBe('C,B,A')
  expect(await log(page)).toEqual(['A03', 'B03', 'B03'])
})

test('code can drag an item by pixels, over another list too', async ({ page }) => {
  const got = await page.evaluate(() => {
    const [a, b] = [
      list('ABC', 'position:absolute;width:100px'),
      list('XY', 'position:absolute;left:200px;width:100px'),
    ]
    const s = pointrix.sortable(a, { group: 'g' })
    pointrix.sortable(b, { group: 'g' })
    const nothing = s.grab()
    const started = s.grab(document.getElementById('A'))
    s.moveBy(200, 30)
    s.release()
    return [nothing, started, [a, b].map((l) => Array.from(l.children, (c) => c.id).join(''))]
  })
  expect(got).toEqual([false, true, ['BC', 'XAY']])
})

test('an item can be dropped where another has just been taken away', async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  const found = await page.evaluate(async () => {
    const errors: string[] = []
    addEventListener('error', (e) => errors.push(e.message))
    const [one, two] = [
      list('ab', 'position:absolute;left:0;top:0;width:100px'),
      list('cde', 'position:absolute;left:300px;top:0;width:100px'),
    ]
    for (const el of [one, two]) pointrix.sortable(el, { group: 'g', threshold: 0, holdDelay: 0 })
    const send = (type: string, x: number, y: number, on: Element | Document = document) =>
      on.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      )
    send('pointerdown', 50, 20, one.children[0])
    send('pointermove', 350, 50)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    // Both within one event, so nobody has been told of the first.
    document.getElementById('d')!.remove()
    send('pointerup', 350, 50)
    await new Promise((r) => setTimeout(r, 400))
    return { errors, two: [...two.children].map((el) => el.id).join('') }
  })
  expect(found.errors).toEqual([])
  expect(found.two).toHaveLength(3)
  expect(found.two).toContain('a')
})
