// What is chosen as one box: moved, on a grid, resized, mirrored, and groups that stay.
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
const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
async function press(page: Page, x: number, y: number, ...path: Array<[number, number]>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [px, py] of path) {
    await page.mouse.move(px, py, { steps: 6 })
    await frames(page)
  }
}

/**
 * A stage at 0, 0 with a to e. Of these b and c are in the group "in", and that is with d in "out".
 * The drawn ones are the same, only on a canvas.
 */
const setup = (page: Page, options: Record<string, unknown> = {}, drawn = false) =>
  page.evaluate(
    ([more, onCanvas]) => {
      const stage = box(0, 0, 'width:900px;height:700px;background:#eee')
      const places: Record<string, number[]> = {
        a: [43, 57, 60, 40],
        b: [211, 105, 50, 50],
        c: [287, 171, 30, 60],
        d: [402, 95, 40, 40],
        e: [600, 400, 80, 80],
      }
      const groups: Record<string, string | null> = { in: 'out', out: null }
      const of: Record<string, string> = { b: 'in', c: 'in', d: 'out' }
      window.groups = groups
      window.of = of
      window.things = {}
      const canvas = document.createElement('canvas')
      if (onCanvas) {
        canvas.style.cssText = 'position:absolute;left:0;top:0;width:900px;height:700px'
        stage.append(canvas)
      }
      for (const [name, [x, y, width, height]] of Object.entries(places)) {
        if (onCanvas) window.things[name] = { name, x, y, width, height, angle: 0 }
        else {
          const el = box(0, 0, `width:${width}px;height:${height}px;transform:translate3d(${x}px,${y}px,0)`, stage)
          el.classList.add('item')
          el.dataset.name = name
          window.things[name] = el
        }
      }
      const nameOf = (it: any) => it.name ?? it.dataset.name
      window.at = (name: string) => {
        const it = window.things[name]
        const r = onCanvas ? it : it.getBoundingClientRect()
        return [r.x, r.y, r.width, r.height].map((n: number) => Math.round(n * 100) / 100)
      }
      const scene = onCanvas
        ? pointrix.scene(canvas, { objects: () => Object.values(window.things), label: (o: any) => o.name })
        : undefined
      window.sel = pointrix.selectable(stage, {
        items: scene ?? '.item',
        parent: (it: any) => (typeof it === 'string' ? groups[it] : of[nameOf(it)]),
        onSelect: () => window.log.push(window.names()),
      })
      window.names = () => window.sel.selected.map(nameOf).join('')
      window.units = () => window.sel.units.map((u: any) => (typeof u === 'string' ? u : nameOf(u))).join()
      const frame = document.createElement('div')
      frame.className = 'frame'
      frame.style.pointerEvents = 'none'
      frame.innerHTML = ['nw', 'se']
        .map(
          (c) =>
            `<b class="${c}" style="pointer-events:auto;position:absolute;width:12px;height:12px;${c === 'nw' ? 'left:-6px;top:-6px' : 'right:-6px;bottom:-6px'}"></b>`,
        )
        .join('')
      stage.append(frame)
      const grid = () => [pointrix.snapGrid({ x: 20, y: 20 })]
      const { resize, ...rest } = more as any
      window.g = pointrix.group(frame, {
        selection: window.sel,
        drag: { modifiers: rest.free ? [] : grid() },
        resize: {
          edges: { top: '.nw', left: '.nw', right: '.se', bottom: '.se' },
          modifiers: rest.free ? [] : grid(),
          ...resize,
        },
        onGroupEnd: (e: any) =>
          window.log.push(
            `${e.kind}${e.items.some((i: any) => i.flipX) ? ' flipped' : ''}${e.cancelled ? ' cancelled' : ''}`,
          ),
        ...(rest.keep && { keepSize: (it: any) => nameOf(it) === rest.keep }),
        ...(rest.minItem && { minItem: rest.minItem }),
      })
      window.box = () => {
        const r = frame.getBoundingClientRect()
        return [r.x, r.y, r.right, r.bottom].map((n) => Math.round(n * 100) / 100)
      }
      window.log = []
    },
    [options, drawn] as const,
  )
const all = (page: Page): Promise<Record<string, number[]>> =>
  page.evaluate(() => Object.fromEntries(Object.keys(window.things).map((n) => [n, window.at(n)])))
/** Firefox tells nothing of a mouse outside of the window. */
const makeRoom = (page: Page) =>
  page.evaluate(() => {
    window.g.drag.grab()
    window.g.drag.moveBy(100, 150)
    window.g.drag.release()
    window.log = []
  })
const names = (page: Page): Promise<string> => page.evaluate(() => window.names())
const frameBox = (page: Page): Promise<number[]> => page.evaluate(() => window.box())
const log = (page: Page): Promise<string[]> => page.evaluate(() => window.log)

for (const drawn of [false, true])
  test.describe(drawn ? 'drawn things' : 'elements', () => {
    test('go to the grid as one box, and nothing shifts inside it', async ({ page }) => {
      await setup(page, {}, drawn)
      const before = await all(page)
      // Any of them can be held, and the box they are in begins at 211, 95.
      await page.mouse.move(420, 110)
      await page.mouse.down()
      let seed = 11
      for (let i = 0; i < 30; i++) {
        seed = (seed * 16807) % 2147483647
        await page.mouse.move(300 + (seed % 400), 100 + ((seed >> 8) % 300))
        await frames(page)
        const now = await all(page)
        const [x, y] = await frameBox(page)
        expect([Math.abs(x % 20), Math.abs(y % 20)]).toEqual([0, 0])
        for (const n of ['b', 'c', 'd'])
          for (const k of [0, 1])
            expect(now[n][k] - now.b[k], `${n} at step ${i}`).toBeCloseTo(before[n][k] - before.b[k], 1)
        expect([now.a, now.e]).toEqual([before.a, before.e])
      }
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await page.waitForTimeout(350)
      expect(await all(page)).toEqual(before)
    })

    test('are resized to the grid by the side that is pulled', async ({ page }) => {
      await setup(page, {}, drawn)
      await page.mouse.click(230, 130)
      expect(await names(page)).toBe('bcd')
      const [left, top, right, bottom] = await frameBox(page)
      await press(page, right, bottom, [right + 107, bottom + 53])
      await page.mouse.up()
      let now = await frameBox(page)
      expect(now[0]).toBeCloseTo(left, 1)
      expect(now[1]).toBeCloseTo(top, 1)
      expect([now[2] % 20, now[3] % 20].map((n) => Math.round(n * 10) / 10)).toEqual([0, 0])
      await press(page, now[0], now[1], [now[0] - 33, now[1] - 28])
      await page.mouse.up()
      const last = await frameBox(page)
      expect(last.slice(2)).toEqual(now.slice(2))
      expect([last[0] % 20, last[1] % 20].map((n) => Math.abs(Math.round(n * 10) / 10))).toEqual([0, 0])
      // The items fill the frame as before.
      now = last
      const items = await all(page)
      expect(items.b[0]).toBeCloseTo(now[0], 0)
      expect(items.d[1]).toBeCloseTo(now[1], 0)
      expect(items.d[0] + items.d[2]).toBeCloseTo(now[2], 0)
      expect(items.c[1] + items.c[3]).toBeCloseTo(now[3], 0)
    })

    test('are chosen by group, one step deeper with each double click', async ({ page }) => {
      await setup(page, {}, drawn)
      const units = () => page.evaluate(() => window.units())
      await page.mouse.click(230, 130)
      expect([await names(page), await units()]).toEqual(['bcd', 'out'])
      await page.mouse.dblclick(230, 130)
      expect([await names(page), await units()]).toEqual(['bc', 'in'])
      await page.mouse.click(420, 110)
      expect([await names(page), await units()]).toEqual(['d', 'd'])
      await page.mouse.dblclick(230, 130)
      expect([await names(page), await units()]).toEqual(['b', 'b'])
      await page.mouse.click(300, 200)
      expect(await names(page)).toBe('c')
      // Out by what is pressed, only as far as it takes.
      await page.mouse.click(420, 110)
      expect([await names(page), await page.evaluate(() => window.sel.scope)]).toEqual(['d', 'out'])
      await page.mouse.click(70, 70)
      expect([await names(page), await page.evaluate(() => window.sel.scope)]).toEqual(['a', null])
      // Straight to the item, and with Shift whole groups.
      await page.keyboard.down('Meta')
      await page.mouse.click(300, 200)
      await page.keyboard.up('Meta')
      expect(await names(page)).toBe('c')
      await page.mouse.click(70, 70)
      await page.keyboard.down('Shift')
      await page.mouse.click(230, 130)
      expect([await names(page), await units()]).toEqual(['abcd', 'a,out'])
      await page.mouse.click(420, 110)
      await page.keyboard.up('Shift')
      expect(await names(page)).toBe('a')
      // A box that touches one takes its group.
      await press(page, 500, 60, [430, 120])
      await page.mouse.up()
      expect(await names(page)).toBe('bcd')
    })

    test('can be mirrored, keep their size, and never vanish', async ({ page }) => {
      await setup(page, { free: true, keep: 'd', resize: { invert: 'reposition' } }, drawn)
      await page.mouse.click(230, 130)
      await makeRoom(page)
      const before = await all(page)
      const [left, top, right, bottom] = await frameBox(page)
      // The right side goes as far to the left of the left side as it was to the right of it.
      await press(page, right, bottom, [left - (right - left), bottom])
      let now = await all(page)
      expect(now.d.slice(2)).toEqual([40, 40])
      // b was at the left side, and is at the right one of what lies to the left of it now.
      expect(now.b[0] + now.b[2]).toBeCloseTo(left, 0)
      expect(now.c[0] + now.c[2]).toBeCloseTo(2 * left - before.c[0], 0)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      now = await all(page)
      expect(now).toEqual(before)
      await press(page, right, bottom, [left - 100, bottom])
      await page.mouse.up()
      expect((await log(page)).filter((l) => l.startsWith('resize'))).toEqual(['resize cancelled', 'resize flipped'])
      expect((await frameBox(page))[1]).toBeCloseTo(top, 0)
    })

    test('stop before the smallest gets too small', async ({ page }) => {
      await setup(page, { free: true, minItem: 10 }, drawn)
      await page.mouse.click(230, 130)
      await makeRoom(page)
      const [left, top, right, bottom] = await frameBox(page)
      await press(page, right, bottom, [left - 200, top - 200])
      await page.mouse.up()
      const { b, c, d } = await all(page)
      expect(Math.min(b[2], c[2], d[2])).toBeCloseTo(10, 1)
      expect(Math.min(b[3], c[3], d[3])).toBeCloseTo(10, 1)
    })

    test('count as one when they are lined up', async ({ page }) => {
      await setup(page, { free: true }, drawn)
      const before = await all(page)
      await page.evaluate(() => window.sel.select(Object.values(window.things)))
      await page.evaluate(() => window.g.arrange(pointrix.align('left')))
      const now = await all(page)
      expect([now.a[0], now.b[0], now.e[0]].map(Math.round)).toEqual([43, 43, 43])
      // Within the group nothing changed.
      expect(now.d[0] - now.b[0]).toBeCloseTo(before.d[0] - before.b[0], 1)
      expect(now.c[0] - now.b[0]).toBeCloseTo(before.c[0] - before.b[0], 1)
    })

    test('work without a mouse', async ({ page }) => {
      await setup(page, { free: true }, drawn)
      const item = (name: string) =>
        drawn ? page.locator('canvas button', { hasText: name }) : page.locator(`[data-name=${name}]`)
      await expect(item('a')).toHaveRole('button')
      await item('b').focus()
      await page.keyboard.press('Space')
      expect(await names(page)).toBe('bcd')
      const before = await all(page)
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Shift+ArrowDown')
      const now = await all(page)
      for (const n of ['b', 'c', 'd'])
        expect([now[n][0] - before[n][0], now[n][1] - before[n][1]].map(Math.round)).toEqual([10, 50])
      for (const want of ['bc', 'b', 'b']) {
        await page.keyboard.press('Enter')
        expect(await names(page)).toBe(want)
      }
      for (const want of ['bc', 'bcd', 'bcd']) {
        await page.keyboard.press('Escape')
        expect(await names(page)).toBe(want)
      }
      await item('a').focus()
      await page.keyboard.press('Shift+Enter')
      expect(await names(page)).toBe('abcd')
      if (!drawn) await expect(item('a')).toHaveAttribute('aria-pressed', 'true')
    })
  })

test('a click on one of several leaves that one, and a drag leaves all', async ({ page }) => {
  await setup(page, { free: true })
  await page.mouse.click(70, 70)
  await page.keyboard.down('Shift')
  await page.mouse.click(640, 440)
  await page.keyboard.up('Shift')
  await press(page, 70, 70, [90, 80])
  await page.mouse.up()
  expect(await names(page)).toBe('ae')
  const now = await all(page)
  expect([now.a.slice(0, 2), now.e.slice(0, 2)]).toEqual([
    [63, 67],
    [620, 410],
  ])
  await page.mouse.click(90, 80)
  expect(await names(page)).toBe('a')
  // One that was not chosen goes at once with the first movement.
  await press(page, 660, 450, [680, 450])
  await page.mouse.up()
  expect(await names(page)).toBe('e')
  expect((await all(page)).e[0]).toBe(640)
})

test('text inside of an item can still be chosen and typed', async ({ page }) => {
  await setup(page, { free: true })
  await page.evaluate(() => {
    window.things.e.innerHTML = '<input style="width:60px">'
  })
  await page.locator('input').click()
  await page.keyboard.type('a b')
  await expect(page.locator('input')).toHaveValue('a b')
  await expect(page.locator('input')).toBeFocused()
  expect((await all(page)).e.slice(0, 2)).toEqual([600, 400])
})

test('a draggable without names leaves those of the selection', async ({ page }) => {
  await setup(page, { free: true })
  await page.evaluate(() => pointrix.draggable(window.things.a, { aria: false }))
  await expect(page.locator('[data-name=a]')).toHaveRole('button')
  await expect(page.locator('[data-name=a]')).toHaveAttribute('tabindex', '0')
})

for (const drawn of [false, true])
  test(`${drawn ? 'drawn' : 'element'} groups keep their angle, and those inside turn along`, async ({ page }) => {
    await setup(page, { free: true }, drawn)
    await page.evaluate(() => {
      window.tilts = {}
      window.g.updateOptions({
        rotate: { handle: '.none' },
        angle: (id: string) => window.tilts[id],
        onGroupEnd: (e: any) => e.groups.forEach((g: any) => (window.tilts[g.group] = g.angle)),
      })
    })
    /** The frame by its corners, which tell its size at any angle. */
    const lies = () =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('.frame')!
        const m = new DOMMatrix(getComputedStyle(el).transform)
        return [el.offsetWidth, el.offsetHeight, (Math.atan2(m.b, m.a) * 180) / Math.PI].map(Math.round)
      })
    await page.mouse.click(230, 130)
    const before = await all(page)
    const level = await lies()
    await page.evaluate(() => window.g.setAngle(30))
    // As close around as it was, and not the larger box around what is turned.
    expect(await lies()).toEqual([level[0], level[1], 30])
    expect(await page.evaluate(() => window.tilts)).toEqual({ in: 30, out: 30 })
    await page.evaluate(() => window.sel.select([]))
    await page.evaluate(() => window.sel.select(['b', 'c', 'd'].map((n) => window.things[n])))
    expect(await lies()).toEqual([level[0], level[1], 30])

    // Alone, the inner one lies at the same angle, and turns without the outer.
    await page.evaluate(() => window.sel.into())
    await page.evaluate(() => window.sel.select(['b', 'c'].map((n) => window.things[n])))
    expect((await lies())[2]).toBe(30)
    await page.evaluate(() => window.g.setAngle(50))
    expect(await page.evaluate(() => window.tilts)).toEqual({ in: 50, out: 30 })
    await page.evaluate(() => window.g.setAngle(30))

    // Resized by its corner, it goes along its own sides, and the corner across stays.
    await page.evaluate(() => window.sel.out())
    const corner = (c: string) =>
      page.locator(`.${c}`).evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      })
    const [still, grip] = [await corner('nw'), await corner('se')]
    const by = 80
    const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]
    await press(page, grip[0], grip[1], [Math.round(grip[0] + by * cos), Math.round(grip[1] + by * sin)])
    await page.mouse.up()
    const wide = await lies()
    expect(Math.abs(wide[0] - level[0] - by)).toBeLessThan(2.5)
    expect(Math.abs(wide[1] - level[1])).toBeLessThan(2.5)
    expect(wide[2]).toBe(30)
    const now = await corner('nw')
    expect(Math.hypot(now[0] - still[0], now[1] - still[1])).toBeLessThan(1)

    // Not a group: level. And back at 0, everything is as it was, only wider.
    await page.evaluate(() => window.sel.select(['a', 'b', 'c', 'd'].map((n) => window.things[n])))
    expect((await lies())[2]).toBe(0)
    await page.evaluate(() => window.sel.select(['b', 'c', 'd'].map((n) => window.things[n])))
    await page.evaluate(() => window.g.setAngle(0))
    const last = await all(page)
    expect(last.b[3]).toBeCloseTo(before.b[3], -1)
    expect((await lies()).slice(2)).toEqual([0])
  })
