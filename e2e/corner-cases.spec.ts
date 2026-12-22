import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.use({ viewport: { width: 1000, height: 700 } })
test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => (window.log = []))
})

const log = (page: Page) => page.evaluate(() => window.log)
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const corner = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect()
    return [r.left, r.top].map(Math.round)
  }, selector)
async function drag(page: Page, x: number, y: number, toX: number, toY: number, release = true) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(toX, toY, { steps: 5 })
  await frame(page)
  if (release) await page.mouse.up()
}

for (const kind of ['dialog', 'popover']) {
  test(`a ${kind} in the top layer ignores the scale of its parent`, async ({ page }) => {
    await page.evaluate((k) => {
      const parent = document.createElement('div')
      parent.style.transform = 'scale(.5)'
      const css = 'width:200px;height:200px;margin:50px;padding:0'
      parent.innerHTML =
        k === 'dialog' ? `<dialog id="it" style="${css}"></dialog>` : `<div popover id="it" style="${css}"></div>`
      document.body.append(parent)
      const it = document.querySelector<any>('#it')!
      if (k === 'dialog') it.showModal()
      else it.showPopover()
      pointrix.draggable(it)
    }, kind)
    const [x, y] = await corner(page, '#it')
    await drag(page, x + 20, y + 20, x + 120, y + 80)
    expect(await corner(page, '#it')).toEqual([x + 100, y + 60])
  })
}

test('layout that shifts during a resize is not taken for growth', async ({ page }) => {
  await page.evaluate(() => {
    const before = document.createElement('div')
    before.id = 'before'
    const it = document.createElement('div')
    it.id = 'it'
    it.style.cssText = 'width:100px;height:100px;margin-top:100px'
    document.body.append(before, it)
    pointrix.resizable(it, { onResizeEnd: () => window.log.push(it.style.transform) })
  })
  await drag(page, 98, 150, 150, 150, false)
  await page.evaluate(() => (document.querySelector<HTMLElement>('#before')!.style.height = '80px'))
  await page.mouse.move(160, 150)
  await frame(page)
  await page.mouse.up()
  expect(await corner(page, '#it')).toEqual([0, 180])
})

test('class options may name several classes', async ({ page }) => {
  await page.evaluate(() => {
    const zone = box(200, 0)
    pointrix.dropzone(zone, { activeClass: 'a b', hoverClass: 'c  d', onDrop: () => window.log.push(zone.className) })
    pointrix.draggable(box(0, 0), { droppable: true })
    pointrix.sortable(list('ABC', 'margin-top:200px'), { dragClass: 'e f' })
  })
  await drag(page, 20, 20, 250, 50)
  await drag(page, 20, 220, 20, 270, false)
  expect(await log(page)).toEqual(['box a b c d'])
  expect(await page.locator('.e.f').count()).toBe(1)
  await page.mouse.up()
  expect(await page.locator('.a, .c, .e, .f').count()).toBe(0)
})

test('bounds may be infinite', async ({ page }) => {
  await page.evaluate(() => {
    window.d = pointrix.draggable(box(50, 50), { bounds: { left: 0, top: 0, right: Infinity, bottom: 300 } })
  })
  await drag(page, 80, 80, 180, 140)
  expect(await page.evaluate(() => window.d.getPosition())).toEqual({ x: 100, y: 60 })
})

test('getSize() knows the size that was set, not where a transition is', async ({ page }) => {
  const sizes = await page.evaluate(() => {
    const r = pointrix.resizable(box(0, 0, 'transition: all .3s'))
    const first = r.getSize()
    r.setSize(200, 200)
    return [first, r.getSize()]
  })
  expect(sizes).toEqual([
    { width: 100, height: 100 },
    { width: 200, height: 200 },
  ])
})

test('a drop that destroys the draggable is still followed by onDragEnd', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    pointrix.dropzone(box(200, 0), {
      onDrop: () => {
        window.log.push('drop')
        d.destroy()
        el.remove()
      },
    })
    const d = pointrix.draggable(el, { droppable: true, momentum: true, onDragEnd: () => window.log.push('end') })
  })
  await drag(page, 20, 20, 250, 50)
  expect(await log(page)).toEqual(['drop', 'end'])
})

test('a release the page never saw cancels, and does not drop', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.dropzone(box(200, 0), { onDrop: () => window.log.push('drop') })
    window.d = pointrix.draggable(box(0, 0), {
      droppable: true,
      onDragEnd: (e: any) => window.log.push(`cancelled ${e.cancelled}`),
    })
    window.addEventListener('pointerup', (e: Event) => e.stopImmediatePropagation(), true)
  })
  await drag(page, 20, 20, 250, 50)
  await page.mouse.move(600, 300)
  expect(await log(page)).toEqual(['cancelled true'])
  expect(await page.evaluate(() => window.d.interacting)).toBe(false)
})

test('a zone whose callback cancels the drag keeps the next ones inactive', async ({ page }) => {
  await page.evaluate(() => {
    window.zones = [
      pointrix.dropzone(box(300, 0), { onActivate: () => d.cancel() }),
      pointrix.dropzone(box(500, 0), { onActivate: () => window.log.push('second') }),
    ]
    const d = pointrix.draggable(box(0, 0), { droppable: true })
  })
  await drag(page, 20, 20, 350, 50)
  expect(await page.evaluate(() => window.zones.map((z: any) => z.isActive))).toEqual([false, false])
  expect(await log(page)).toEqual([])
})

test('an aborted signal leaves the successor of a destroyed zone alone', async ({ page }) => {
  const role = await page.evaluate(() => {
    const el = box(0, 0)
    const before = new AbortController()
    pointrix.dropzone(el, { signal: before.signal }).destroy()
    pointrix.dropzone(el)
    before.abort()
    return el.hasAttribute('aria-dropeffect')
  })
  expect(role).toBe(true)
})

test('modifiers can be swapped during a drag', async ({ page }) => {
  await page.evaluate(() => {
    window.d = pointrix.draggable(box(0, 0))
  })
  await drag(page, 50, 50, 173, 173, false)
  await page.evaluate(() => window.d.updateOptions({ modifiers: [pointrix.snapGrid({ x: 50, y: 50 })] }))
  await frame(page)
  expect(await page.evaluate(() => window.d.getPosition())).toEqual({ x: 100, y: 100 })
  await page.mouse.up()
})

test('auto-scroll goes on when its modifier is replaced at the edge', async ({ page }) => {
  await page.evaluate(() => {
    window.d = pointrix.draggable(box(0, 100), { modifiers: [pointrix.autoScroll()] })
  })
  await drag(page, 50, 150, 60, 692, false)
  const at = await page.evaluate(() => {
    window.d.updateOptions({ modifiers: [pointrix.autoScroll()] })
    return scrollY
  })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(at + 50)
  await page.mouse.up()
})

test('a callback replaced during a sort is the one that is called', async ({ page }) => {
  await page.evaluate(() => {
    const say = (what: string) => () => window.log.push(what)
    window.s = pointrix.sortable(list('ABC'), { onSort: say('old'), onSortEnd: say('old end') })
    window.swap = () => window.s.updateOptions({ onSort: say('new'), onSortEnd: say('new end'), dragClass: 'later' })
  })
  await drag(page, 20, 20, 20, 25, false)
  await page.evaluate(() => window.swap())
  await page.mouse.move(20, 70)
  await frame(page)
  expect(await page.locator('.later').count()).toBe(0)
  await page.mouse.up()
  expect(await log(page)).toEqual(['new', 'new end'])
})

test('a grid that moves up when the placeholder leaves the list above it takes the item where it points', async ({
  page,
}) => {
  await page.evaluate(() => {
    const css = 'width:210px;margin-bottom:10px;'
    const lists = [
      list('S', 'position:absolute;left:400px;top:0;width:100px'),
      list('abc', css),
      list('123456789', `${css}display:flex;flex-wrap:wrap`),
    ]
    for (const li of document.querySelectorAll('li')) li.style.cssText = 'width:70px;height:60px'
    lists.forEach((l, i) => pointrix.sortable(l, { group: 'g', axis: i === 2 ? 'xy' : 'y', autoScroll: false }))
  })
  await drag(page, 435, 30, 100, 90, false)
  // Through the list and into the grid, to its second row.
  const second = await page.evaluate(() => {
    const r = document.getElementById('5')!.getBoundingClientRect()
    return [r.left + 40, r.top + 30 - 60]
  })
  await page.mouse.move(second[0], second[1], { steps: 8 })
  await frame(page)
  await page.mouse.up()
  const order = await page.evaluate(() => [...document.querySelectorAll('ul')[2].children].map((c) => c.id).join(''))
  expect(order).toBe('12345S6789')
})

test('an item removed between the press and the first move is not sorted', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluate(() => {
    window.s = pointrix.sortable(list('ABC'))
  })
  await page.mouse.move(20, 20)
  await page.mouse.down()
  await page.evaluate(() => document.getElementById('A')!.remove())
  await page.mouse.move(20, 90, { steps: 4 })
  await page.mouse.up()
  expect(
    await page.evaluate(() =>
      window.s
        .getOrder()
        .map((el: Element) => el.id)
        .join(''),
    ),
  ).toBe('BC')
  expect(errors).toEqual([])
})

test('an item the app moves to an older list keeps its position for assistive technology', async ({ page }) => {
  const attrs = await page.evaluate(async () => {
    const [older, newer] = [list('AB'), list('XY')]
    for (const l of [older, newer]) pointrix.sortable(l, { updateDOM: false })
    const x = document.getElementById('X')!
    older.append(x)
    await Promise.resolve()
    return [x.ariaPosInSet, x.ariaSetSize, x.style.touchAction]
  })
  expect(attrs).toEqual(['3', '3', 'manipulation'])
})
