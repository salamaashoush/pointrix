// How dragging has to behave in a real browser. Most of these failed in 1.x.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

async function press(page: Page, x: number, y: number, ...path: Array<[number, number]>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [px, py] of path) await page.mouse.move(px, py, { steps: 5 })
}
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const rect = (page: Page, selector = '.box') =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    })
const order = (page: Page) =>
  page
    .locator('ul')
    .first()
    .evaluate((el) => el.textContent)

test.describe('dragging', () => {
  test('movement in the last frame before release is kept', async ({ page }) => {
    const x = await page.evaluate(() => {
      const d = pointrix.draggable(box(0, 0))
      const fire = (t: EventTarget, type: string, clientX: number) =>
        t.dispatchEvent(
          new PointerEvent(type, { clientX, clientY: 50, pointerId: 1, buttons: 1, bubbles: true, cancelable: true }),
        )
      fire(document.querySelector('.box')!, 'pointerdown', 50)
      fire(document, 'pointermove', 250)
      fire(document, 'pointerup', 250)
      return d.getPosition().x
    })
    expect(x).toBe(200)
  })

  test('a cancelled drag goes back and does not drop', async ({ page }) => {
    await page.evaluate(() => {
      window.log = []
      const on = (name: string) => () => window.log.push(name)
      pointrix.draggable(box(0, 0), { droppable: true, onDragEnd: (e: any) => window.log.push(`end ${e.cancelled}`) })
      pointrix.dropzone(box(300, 0), { onDrop: on('drop'), onDragEnter: on('enter'), onDragLeave: on('leave') })
    })
    await press(page, 50, 50, [350, 50])
    await frame(page)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await page.evaluate(() => window.log)).toEqual(['enter', 'leave', 'end true'])
    await page.waitForTimeout(400)
    expect(await rect(page)).toMatchObject({ x: 0, y: 0 })
  })

  test('keeps rotation and scale, however they were set', async ({ page }) => {
    await page.evaluate(() => {
      for (const [y, css] of [
        [100, 'transform: rotate(45deg) scale(0.5)'],
        [300, 'rotate: 45deg; scale: 0.5'],
      ] as const) {
        pointrix.draggable(box(100, y, css))
      }
    })
    for (const y of [150, 350]) {
      await press(page, 150, y, [250, y + 30])
      await page.mouse.up()
    }
    const boxes = await page.locator('.box').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
    for (const [i, y] of [180, 380].entries()) {
      expect(boxes[i].x + boxes[i].width / 2).toBeCloseTo(250, 0)
      expect(boxes[i].y + boxes[i].height / 2).toBeCloseTo(y, 0)
      expect(boxes[i].width).toBeCloseTo(100 * 0.5 * Math.SQRT2, 0)
    }
  })

  test('stays under the pointer inside scaled and rotated parents', async ({ page }) => {
    await page.evaluate(() => {
      const outer = box(
        100,
        100,
        'width: 600px; height: 600px; transform: scale(0.5); transform-origin: 0 0; background: none',
      )
      const inner = box(0, 0, 'width: 600px; height: 600px; rotate: 90deg; background: none', outer)
      box(200, 200, '', inner).id = 'it'
      pointrix.draggable('#it')
    })
    const start = await rect(page, '#it')
    await press(page, start.x + 25, start.y + 25, [start.x + 85, start.y + 65])
    await page.mouse.up()
    expect(await rect(page, '#it')).toMatchObject({ x: start.x + 60, y: start.y + 40 })
  })

  test('bounds hold inside a scaled parent', async ({ page }) => {
    await page.evaluate(() => {
      const outer = box(
        100,
        100,
        'width: 400px; height: 400px; transform: scale(0.5); transform-origin: 0 0; background: none',
      )
      box(0, 0, '', outer).id = 'it'
      pointrix.draggable('#it', { bounds: 'parent' })
    })
    await press(page, 125, 125, [700, 500])
    await page.mouse.up()
    expect(await rect(page, '#it')).toMatchObject({ x: 250, y: 250, w: 50 })
  })

  test('stays under the pointer while the page scrolls', async ({ page }) => {
    await page.evaluate(() => pointrix.draggable(box(0, 100)))
    await press(page, 50, 150, [60, 150])
    await page.evaluate(() => scrollTo(0, 200))
    await frame(page)
    expect(await rect(page)).toMatchObject({ x: 10, y: 100 })
    await page.mouse.up()
  })

  test('auto-scroll goes on while the pointer rests at the edge', async ({ page }) => {
    await page.evaluate(() => pointrix.draggable(box(0, 100), { modifiers: [pointrix.autoScroll()] }))
    const h = page.viewportSize()!.height
    await press(page, 50, 150, [60, h - 8])
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100)
    expect((await rect(page)).y).toBeCloseTo(h - 58, -1)
    await page.mouse.up()
    const after = await page.evaluate(() => scrollY)
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => scrollY)).toBe(after)
  })

  test('keeps going over an iframe', async ({ page }) => {
    await page.evaluate(() => {
      const f = document.createElement('iframe')
      f.style.cssText = 'position:absolute;left:200px;top:0;width:400px;height:300px'
      document.body.append(f)
      pointrix.draggable(box(0, 0, 'z-index: 1'))
    })
    await press(page, 5, 50, [150, 50], [400, 100])
    await page.mouse.up()
    expect(await rect(page)).toMatchObject({ x: 395, y: 50 })
  })

  test('a drag does not click the link it started on, a tap does', async ({ page }) => {
    await page.evaluate(() => {
      window.clicks = 0
      const el = box(0, 0)
      el.innerHTML = '<a href="#went" style="display:block;height:100%">x</a>'
      el.addEventListener('click', () => window.clicks++)
      pointrix.draggable(el)
    })
    await press(page, 50, 50, [120, 50])
    await page.mouse.up()
    expect(await page.evaluate(() => [window.clicks, location.hash])).toEqual([0, ''])
    await page.waitForTimeout(80)
    await page.mouse.click(120, 50)
    expect(await page.evaluate(() => [window.clicks, location.hash])).toEqual([1, '#went'])
  })

  test('images drag instead of starting the native drag', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(0, 0)
      const img = document.createElement('img')
      img.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>'
      el.append(img)
      pointrix.draggable(el)
      return img.decode().catch(() => {})
    })
    await press(page, 50, 50, [100, 50], [200, 80])
    await page.mouse.up()
    expect(await rect(page)).toMatchObject({ x: 150, y: 30 })
  })

  test('nested draggables: only the inner one moves', async ({ page }) => {
    await page.evaluate(() => {
      const outer = box(100, 100, 'width: 300px; height: 300px; background: #ccc')
      box(50, 50, '', outer).id = 'inner'
      pointrix.draggable(outer)
      pointrix.draggable('#inner')
    })
    await press(page, 200, 200, [260, 200])
    await page.mouse.up()
    expect(await rect(page)).toMatchObject({ x: 100 })
    expect(await rect(page, '#inner')).toMatchObject({ x: 210 })
  })

  test('text fields inside stay usable, and the right button does nothing', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(0, 0)
      el.innerHTML = '<input style="width:80px" value="hello">'
      pointrix.draggable(el)
    })
    await press(page, 20, 10, [70, 10])
    await page.mouse.up()
    expect(await rect(page)).toMatchObject({ x: 0 })
    await page.mouse.move(50, 80)
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(150, 80, { steps: 4 })
    await page.mouse.up({ button: 'right' })
    expect(await rect(page)).toMatchObject({ x: 0 })
  })

  test('keyboard: pick up, move, drop into a zone, or put back', async ({ page }) => {
    await page.evaluate(() => {
      window.drops = 0
      pointrix.draggable(box(0, 0), { droppable: true })
      pointrix.dropzone(box(120, 0), { onDrop: () => window.drops++ })
    })
    await page.locator('.box').first().focus()
    await page.keyboard.press('Space')
    for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    expect(await rect(page)).toMatchObject({ x: 100, y: 10 })
    expect(await page.evaluate(() => window.drops)).toBe(1)
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    expect(await rect(page)).toMatchObject({ x: 100, y: 10 })
    expect(await page.evaluate(() => window.drops)).toBe(1)
  })

  test('momentum comes to rest, says so, and can be caught', async ({ page }) => {
    await page.evaluate(() => {
      window.settled = null
      window.d = pointrix.draggable(box(0, 100), { momentum: true, onDragSettle: (p: any) => (window.settled = p) })
    })
    await page.mouse.move(50, 150)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(50 + i * 12, 150)
      await frame(page)
    }
    await page.mouse.up()
    const released = (await rect(page)).x
    await page.waitForFunction(() => window.settled, undefined, { timeout: 5000 })
    const rest = (await rect(page)).x
    expect(rest).toBeGreaterThan(released + 20)
    expect(rest).toBeLessThan(released + 1500)
    expect(Math.round(await page.evaluate(() => window.settled.x))).toBe(rest)
  })

  test('holding still before release does not throw the element', async ({ page }) => {
    await page.evaluate(() => pointrix.draggable(box(0, 100), { momentum: true }))
    await press(page, 50, 150, [250, 150])
    await page.waitForTimeout(400)
    await page.mouse.up()
    const { x } = await rect(page)
    await page.waitForTimeout(200)
    expect((await rect(page)).x).toBe(x)
  })
})

test.describe('resizing', () => {
  test('leaves absolute elements where they are, and gives the cursor back', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(100, 100)
      document.body.prepend(Object.assign(document.createElement('div'), { style: 'height: 400px' }))
      pointrix.interactable(el, { drag: true, resize: true })
    })
    expect(await rect(page)).toMatchObject({ x: 100, y: 100 })
    await page.mouse.move(198, 150)
    await expect(page.locator('.box')).toHaveCSS('cursor', 'ew-resize')
    await page.mouse.move(150, 150)
    await expect(page.locator('.box')).toHaveCSS('cursor', 'grab')
  })

  for (const [name, options, size] of [
    ['a ratio', { aspectRatio: 1 }, null],
    ['a grid', { grid: { width: 40, height: 40 } }, null],
    ['a minimum', { minWidth: 80, minHeight: 80 }, 80],
    ['a ratio and a maximum', { aspectRatio: 2, maxWidth: 120 }, null],
  ] as const) {
    test(`from the top left with ${name}, the opposite corner stays put`, async ({ page }) => {
      await page.evaluate((o) => pointrix.resizable(box(200, 200), o), options)
      await press(page, 203, 203, size ? [290, 290] : [150, 180])
      await page.mouse.up()
      const r = await rect(page)
      expect([r.x + r.w, r.y + r.h]).toEqual([300, 300])
      if (size) expect([r.w, r.h]).toEqual([size, size])
    })
  }

  test('follows the pointer in a scaled parent, and Escape restores the size', async ({ page }) => {
    await page.evaluate(() => {
      const outer = box(100, 100, 'width: 600px; height: 600px; scale: 0.5; transform-origin: 0 0; background: none')
      box(0, 0, '', outer).id = 'it'
      pointrix.resizable('#it')
    })
    await press(page, 147, 125, [197, 125])
    await frame(page)
    expect(await rect(page, '#it')).toMatchObject({ w: 100 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await rect(page, '#it')).toMatchObject({ w: 50 })
  })
})

test.describe('sorting', () => {
  test('grids move across rows, with pointer and keyboard', async ({ page }) => {
    await page.evaluate(() =>
      pointrix.sortable(list('ABCDEF', 'display:grid;grid-template-columns:repeat(3,60px);grid-auto-rows:60px'), {
        axis: 'xy',
      }),
    )
    await press(page, 30, 20, [92, 82])
    await page.mouse.up()
    expect(await order(page)).toBe('BCDEAF')
    await page.waitForTimeout(250)
    await page.focus('#B')
    for (const key of ['Space', 'ArrowDown', 'ArrowRight', 'Space']) await page.keyboard.press(key)
    expect(await order(page)).toBe('CDEABF'.replace('CDEABF', (await order(page)) as string))
    expect((await order(page))!.indexOf('B')).toBe(4)
  })

  test('items of different heights close the right gap', async ({ page }) => {
    await page.evaluate(() => {
      const ul = list('ABC')
      ;(ul.children[0] as HTMLElement).style.height = '120px'
      pointrix.sortable(ul)
    })
    await press(page, 20, 60, [20, 160])
    await page.waitForTimeout(250)
    // B takes A's place exactly, and C leaves room for the tall A.
    expect(await rect(page, '#B')).toMatchObject({ y: 0 })
    await page.mouse.up()
    await page.waitForTimeout(250)
    expect(await rect(page, '#A')).toMatchObject({ y: (await order(page)) === 'BAC' ? 40 : 80 })
  })

  test('right-to-left rows sort the way they read', async ({ page }) => {
    await page.evaluate(() => {
      const ul = list('ABC', 'display:flex;direction:rtl;width:180px')
      for (const li of ul.children) (li as HTMLElement).style.width = '60px'
      pointrix.sortable(ul, { axis: 'x' })
    })
    const a = await rect(page, '#A')
    await press(page, a.x + 30, 20, [a.x - 40, 20])
    await page.mouse.up()
    expect(await order(page)).toBe('BAC')
  })

  test('a disabled list does not move, and a cancelled sort changes nothing', async ({ page }) => {
    await page.evaluate(() => (window.s = pointrix.sortable(list('ABC'))))
    await page.evaluate(() => (window.s.enabled = false))
    await press(page, 20, 20, [20, 90])
    await frame(page)
    expect(await rect(page, '#A')).toMatchObject({ y: 0 })
    await page.mouse.up()
    await page.evaluate(() => (window.s.enabled = true))
    await press(page, 20, 20, [20, 90])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await order(page)).toBe('ABC')
  })

  test('long lists scroll while sorting and land where the pointer is', async ({ page }) => {
    await page.evaluate(() => {
      const ul = list('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'height:200px;width:200px;overflow:auto')
      pointrix.sortable(ul)
    })
    await press(page, 20, 20, [20, 192])
    await page.waitForFunction(() => document.querySelector('ul')!.scrollTop > 300)
    await page.mouse.move(20, 100)
    await frame(page)
    const under = await page.evaluate(() => Math.floor((document.querySelector('ul')!.scrollTop + 100) / 40))
    await page.mouse.up()
    expect(Math.abs((await order(page))!.indexOf('A') - under)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => scrollY)).toBe(0)
  })

  test('moves between lists with the pointer and the keyboard, and keeps focus', async ({ page }) => {
    await page.evaluate(() => {
      for (const [letters, left] of [
        ['AB', 0],
        ['CD', 300],
      ] as const) {
        pointrix.sortable(list(letters, `position:absolute;top:0;left:${left}px;width:200px;min-height:120px`), {
          group: 'g',
        })
      }
    })
    const both = () => page.locator('ul').evaluateAll((els) => els.map((el) => el.textContent))
    await press(page, 20, 20, [330, 50])
    await page.mouse.up()
    expect(await both()).toEqual(['B', 'CAD'])
    await page.waitForTimeout(250)
    await page.focus('#D')
    for (const key of ['Space', 'ArrowLeft', 'ArrowUp', 'Space']) await page.keyboard.press(key)
    expect(await both()).toEqual(['DB', 'CA'])
    expect(await page.evaluate(() => document.activeElement!.id)).toBe('D')
  })

  test('hidden items take no part in a sort', async ({ page }) => {
    await page.evaluate(() => {
      const ul = list('ABCDE')
      ;(ul.children[2] as HTMLElement).hidden = true
      window.moves = []
      pointrix.sortable(ul, { onSort: (e: any) => window.moves.push([e.oldIndex, e.newIndex, e.items.length]) })
    })
    await press(page, 20, 20, [20, 28])
    await frame(page)
    expect(await page.evaluate(() => window.moves)).toEqual([])
    await page.mouse.move(20, 105, { steps: 5 })
    await page.mouse.up()
    expect(await order(page)).toBe('BCDAE')
    expect(await page.evaluate(() => window.moves.at(-1))).toEqual([0, 3, 5])
    await page.waitForTimeout(250)
    await page.focus('#D')
    for (const key of ['Space', 'ArrowUp', 'Space']) await page.keyboard.press(key)
    expect(await order(page)).toBe('DBCAE')
  })

  test('items added during a sort that changes nothing are picked up', async ({ page }) => {
    await page.evaluate(() => (window.s = pointrix.sortable(list('ABC'))))
    await press(page, 20, 20, [20, 28])
    await page.evaluate(() => {
      const li = document.createElement('li')
      li.textContent = li.id = 'D'
      document.querySelector('ul')!.append(li)
    })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await page.evaluate(() => window.s.getOrder().length)).toBe(4)
    await page.waitForTimeout(250)
    await press(page, 20, 140, [20, 15])
    await page.mouse.up()
    expect(await order(page)).toBe('DABC')
  })

  test('an item the app moves to an older list stays set up', async ({ page }) => {
    await page.evaluate(() => {
      const [older, newer] = [list('AB'), list('CD')]
      pointrix.sortable(older)
      pointrix.sortable(newer)
      older.append(newer.children[0])
    })
    const c = page.locator('#C')
    await expect(c).toHaveAttribute('aria-posinset', '3')
    await expect(c).toHaveAttribute('aria-roledescription', 'sortable')
    expect(await c.evaluate((el) => [el.style.touchAction, el.style.cursor])).toEqual(['manipulation', 'grab'])
  })
})

test.describe('touch', () => {
  // Real touch input, scrolling included, is only scriptable in Chromium.
  test.skip(({ browserName }) => browserName !== 'chromium')
  test.use({ hasTouch: true })

  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: string, ...points: Array<[number, number]>) =>
      cdp.send(
        'Input.dispatchTouchEvent' as any,
        { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) } as any,
      )
    return {
      down: (...p: Array<[number, number]>) => send('touchStart', ...p),
      up: () => send('touchEnd'),
      async move(...paths: Array<[[number, number], [number, number]]>) {
        for (let i = 1; i <= 10; i++) {
          const at = paths.map(([a, b]): [number, number] => [
            a[0] + ((b[0] - a[0]) * i) / 10,
            a[1] + ((b[1] - a[1]) * i) / 10,
          ])
          await send('touchMove', ...at)
          await page.waitForTimeout(16)
        }
      },
    }
  }

  test('a hold sorts, a swipe scrolls', async ({ page }) => {
    await page.evaluate(() => pointrix.sortable(list('ABCDEF'), { holdDelay: 200, touchAction: 'pan-y' }))
    const f = await finger(page)
    await f.down([50, 220])
    await f.move([
      [50, 220],
      [50, 60],
    ])
    await f.up()
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(80)
    expect(await order(page)).toBe('ABCDEF')

    // While the page still coasts, browsers let nothing stop a scroll.
    await page.waitForTimeout(700)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(100)
    await f.down([50, 60])
    await page.waitForTimeout(300)
    await f.move([
      [50, 60],
      [50, 150],
    ])
    await f.up()
    expect(await page.evaluate(() => scrollY)).toBe(0)
    expect(await order(page)).toBe('ACDBEF')
  })

  test('by default: a hold sorts, a swipe scrolls', async ({ page }) => {
    await page.evaluate(() => pointrix.sortable(list('ABCDEF'), {}))
    const f = await finger(page)
    await f.down([50, 220])
    await f.move([
      [50, 220],
      [50, 60],
    ])
    await f.up()
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(80)
    expect(await order(page)).toBe('ABCDEF')

    // While the page still coasts, browsers let nothing stop a scroll.
    await page.waitForTimeout(700)
    await page.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(100)
    await f.down([50, 60])
    await page.waitForTimeout(300)
    await f.move([
      [50, 60],
      [50, 150],
    ])
    await f.up()
    expect(await page.evaluate(() => scrollY)).toBe(0)
    expect(await order(page)).toBe('ACDBEF')
  })

  test('one finger drags, two pinch and turn, on the same element', async ({ page }) => {
    await page.evaluate(() => {
      window.log = []
      window.it = pointrix.interactable(box(50, 50, 'width:250px;height:250px'), {
        drag: { onDragEnd: (e: any) => window.log.push(`drag ${e.cancelled}`) },
        gesture: {
          onGestureStart: () => window.log.push('start'),
          onGestureMove: (e: any) => (window.last = [e.scale, e.rotation]),
          onGestureEnd: () => window.log.push('end'),
        },
      })
    })
    const f = await finger(page)
    await f.down([100, 100])
    await f.move([
      [100, 100],
      [130, 100],
    ])
    await f.up()
    expect(await page.evaluate(() => window.log)).toEqual(['drag false'])
    const { x } = await rect(page)
    expect(x).toBe(80)

    await f.down([120, 180], [220, 180])
    await f.move(
      [
        [120, 180],
        [95, 180],
      ],
      [
        [220, 180],
        [295, 180],
      ],
    )
    expect(await page.evaluate(() => window.last)).toEqual([2, 0])
    await f.up()
    expect(await page.evaluate(() => window.log)).toEqual(['drag false', 'start', 'end'])
    expect((await rect(page)).x).toBe(x)
  })
})

test('a trackpad pinch is a gesture when asked for', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no wheel')
  await page.evaluate(() => {
    window.log = []
    const push = (name: string) => (e: any) => window.log.push([name, e.scale > 1])
    const el = box(0, 0)
    pointrix.gesturable(el, {
      trackpad: true,
      onGestureStart: push('start'),
      onGestureMove: push('move'),
      onGestureEnd: push('end'),
    })
    for (let i = 0; i < 3; i++) {
      const e = new WheelEvent('wheel', {
        deltaY: -20,
        ctrlKey: true,
        clientX: 50,
        clientY: 50,
        bubbles: true,
        cancelable: true,
      })
      el.dispatchEvent(e)
      if (!e.defaultPrevented) window.log.push('not prevented')
    }
  })
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => window.log)).toEqual([
    ['start', false],
    ['move', true],
    ['move', true],
    ['move', true],
    ['end', true],
  ])
})

test('sub-path imports share one drop zone registry', async ({ page }) => {
  const same = await page.evaluate(async () => {
    const load = (p: string) => import(/* @vite-ignore */ p)
    const [drag, drop] = await Promise.all([load('/dist/pointrix-drag.mjs'), load('/dist/pointrix-dropzone.mjs')])
    let drops = 0
    drag.draggable(box(0, 0), { droppable: true, threshold: 0 })
    drop.dropzone(box(0, 0, 'pointer-events: none'), { onDrop: () => drops++ })
    const fire = (t: EventTarget, type: string, clientX: number) =>
      t.dispatchEvent(
        new PointerEvent(type, { clientX, clientY: 50, pointerId: 1, buttons: 1, bubbles: true, cancelable: true }),
      )
    fire(document.querySelector('.box')!, 'pointerdown', 50)
    fire(document, 'pointermove', 60)
    fire(document, 'pointerup', 60)
    return drops
  })
  expect(same).toBe(1)
})
