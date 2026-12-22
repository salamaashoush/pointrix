// Groups, long lists, things from outside the page, game controllers, and the modifiers that shape a movement.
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
const log = (page: Page) => page.evaluate(() => window.log)
const spot = (page: Page) => page.evaluate(() => window.d.getPosition())

test.describe('modifiers', () => {
  test('along keeps to a ring, goes all the way round, and does not cut across', async ({ page }) => {
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<svg style="position:absolute;left:100px;top:100px" width="300" height="300"><circle cx="150" cy="150" r="100" fill="none" stroke="red"/></svg>',
      )
      const el = box(330, 230, 'width:40px;height:40px')
      window.way = pointrix.along({ path: document.querySelector('circle'), onProgress: (p: number) => (window.p = p) })
      window.d = pointrix.draggable(el, { modifiers: [window.way] })
    })
    const far = () =>
      page.evaluate(() => {
        const r = document.querySelector('.box')!.getBoundingClientRect()
        return Math.hypot(r.x + r.width / 2 - 250, r.y + r.height / 2 - 250)
      })
    await press(page, 350, 250, [400, 400])
    expect(await far()).toBeCloseTo(100, 0)
    expect(await page.evaluate(() => window.p)).toBeCloseTo(0.125, 1)
    for (const [at, share] of [
      [[250, 420], 0.25],
      [[80, 250], 0.5],
      [[250, 60], 0.75],
    ] as const) {
      await page.mouse.move(at[0], at[1], { steps: 8 })
      await frames(page)
      expect(await far()).toBeCloseTo(100, 0)
      expect(await page.evaluate(() => window.p)).toBeCloseTo(share, 1)
    }
    await page.mouse.up()
    await page.evaluate(() =>
      window.way.place(Object.assign(window.d, { element: document.querySelector('.box') }), 0.5),
    )
    const left = await page.evaluate(() => document.querySelector('.box')!.getBoundingClientRect().x)
    expect(left).toBeCloseTo(130, 0)
  })

  test('solid stops at a wall, slides along it, and is not jumped over', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(100, 100, 'width:50px;height:50px')
      const wall = box(300, 0, 'width:20px;height:400px;background:#000')
      window.d = pointrix.draggable(el, {
        modifiers: [pointrix.solid({ obstacles: () => [wall], onHit: () => window.log.push('hit') })],
      })
    })
    await page.mouse.move(125, 125)
    await page.mouse.down()
    // In one jump to the other side.
    await page.mouse.move(600, 200)
    await frames(page)
    expect(await spot(page)).toEqual({ x: 150, y: 75 })
    await page.mouse.move(600, 380)
    await frames(page)
    expect(await spot(page)).toEqual({ x: 150, y: 255 })
    expect(await log(page)).toEqual(['hit'])
    // Around the end of it.
    await page.mouse.move(200, 500)
    await frames(page)
    await page.mouse.move(600, 500)
    await frames(page)
    expect((await spot(page)).x).toBe(475)
    await page.mouse.up()
  })

  test('spring catches up while the pointer rests', async ({ page }) => {
    await page.evaluate(() => {
      window.d = pointrix.draggable(box(100, 100), {
        modifiers: [pointrix.spring()],
        onDragMove: () => window.log.push(1),
      })
    })
    await page.mouse.move(150, 150)
    await page.mouse.down()
    await page.mouse.move(350, 150)
    await frames(page)
    expect((await spot(page)).x).toBeLessThan(190)
    await expect.poll(async () => (await spot(page)).x).toBe(200)
    const calls = (await log(page)).length
    expect(calls).toBeGreaterThan(5)
    await page.waitForTimeout(100)
    // At rest it asks for no more frames.
    expect((await log(page)).length).toBe(calls)
    await page.mouse.up()
  })

  test('stops takes a flick to the next one, and a key too', async ({ page }) => {
    await page.evaluate(() => {
      window.d = pointrix.draggable(box(100, 100), {
        axis: 'y',
        modifiers: [pointrix.stops({ y: [0, 200, 400], onStop: (s: any) => window.log.push(s.y) })],
      })
    })
    await press(page, 150, 150, [150, 230])
    await page.waitForTimeout(250)
    await page.mouse.up()
    expect(await log(page)).toEqual([0])
    await page.waitForTimeout(350)
    await page.mouse.move(150, 150)
    await page.mouse.down()
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(150, 150 + i * 12)
      await frames(page)
    }
    await page.mouse.up()
    expect((await log(page)).at(-1)).toBeGreaterThan(0)
    await page.evaluate(() => window.d.setPosition(0, 0))
    await page.locator('.box').focus()
    for (const key of ['Space', 'ArrowDown', 'Space']) await page.keyboard.press(key)
    expect((await log(page)).at(-1)).toBe(1)
  })

  test('straight, only while a key is down', async ({ page }) => {
    await page.evaluate(() => {
      window.d = pointrix.draggable(box(100, 100), {
        modifiers: [pointrix.when((e: any) => e.shiftKey, pointrix.straight())],
      })
    })
    await press(page, 150, 150, [250, 170])
    expect(await spot(page)).toEqual({ x: 100, y: 20 })
    await page.keyboard.down('Shift')
    await frames(page)
    const { x, y } = await spot(page)
    expect([x, Math.round(y)]).toEqual([100, 0])
    await page.keyboard.up('Shift')
    await frames(page)
    expect(await spot(page)).toEqual({ x: 100, y: 20 })
    await page.mouse.up()
  })
})

test.describe('group', () => {
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      const stage = box(50, 50, 'width:900px;height:700px;background:#eee')
      window.a = box(100, 100, '', stage)
      window.b = box(300, 200, 'transform:rotate(90deg);height:60px', stage)
      const frame = document.createElement('div')
      frame.innerHTML =
        '<b class="corner" style="position:absolute;right:-5px;bottom:-5px;width:10px;height:10px"></b><b class="knob" style="position:absolute;left:50%;top:-30px;width:10px;height:10px;margin-left:-5px"></b>'
      stage.append(frame)
      window.frame = frame
      window.g = pointrix.group(frame, {
        items: () => [window.a, window.b],
        resize: { edges: { right: '.corner', bottom: '.corner' } },
        rotate: { handle: '.knob' },
        onGroupEnd: (e: any) => window.log.push(e.kind),
      })
    }),
  )
  const boxes = (page: Page) =>
    page.evaluate(() =>
      [window.a, window.b, window.frame].map((el: HTMLElement) => {
        const r = el.getBoundingClientRect()
        return [r.x - 50, r.y - 50, r.width, r.height].map(Math.round)
      }),
    )

  test('goes around the items, and moves and resizes them together', async ({ page }) => {
    // b is 100 by 60 lying on its side, around 350, 230.
    expect(await boxes(page)).toEqual([
      [100, 100, 100, 100],
      [320, 180, 60, 100],
      [100, 100, 280, 180],
    ])
    await press(page, 260, 200, [290, 220])
    await page.mouse.up()
    expect(await boxes(page)).toEqual([
      [130, 120, 100, 100],
      [350, 200, 60, 100],
      [130, 120, 280, 180],
    ])
    // Twice as wide, half as much higher.
    await press(page, 460, 350, [740, 440])
    expect(await boxes(page)).toEqual([
      [130, 120, 200, 150],
      [570, 240, 120, 150],
      [130, 120, 560, 270],
    ])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await boxes(page)).toEqual([
      [130, 120, 100, 100],
      [350, 200, 60, 100],
      [130, 120, 280, 180],
    ])
    expect(await log(page)).toEqual(['move', 'resize'])
  })

  test('turns them around its centre, and goes on from there', async ({ page }) => {
    // The centre is at 240, 190 in the stage. A quarter turn.
    await press(page, 290, 125, [400, 240])
    await page.mouse.up()
    const [a, b] = await boxes(page)
    expect(a).toEqual([230, 50, 100, 100])
    expect(b).toEqual([150, 270, 100, 60])
    expect(await page.evaluate(() => pointrix.rotatable(window.b).getAngle())).toBe(180)
    // Another one is chosen, and the frame fits it with its angle.
    await page.evaluate(() => window.g.updateOptions({ items: () => [window.a] }))
    expect((await boxes(page))[2]).toEqual([230, 50, 100, 100])
    expect(await page.evaluate(() => Math.round(window.g.rotate.getAngle()))).toBe(90)
    await page.evaluate(() => window.g.updateOptions({ items: () => [] }))
    await expect(page.locator('.corner')).toBeHidden()
  })
})

test.describe('virtual lists', () => {
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      // A thousand rows of 40 pixels, of which about a dozen are there.
      document.body.innerHTML =
        '<div id="view" style="position:absolute;left:50px;top:50px;width:300px;height:400px;overflow:auto"><div id="rows" style="position:relative;height:40000px"></div></div>'
      window.data = Array.from({ length: 1000 }, (_, i) => `row ${i}`)
      const view = document.querySelector<HTMLElement>('#view')!
      const rows = document.querySelector<HTMLElement>('#rows')!
      const made = new Map<number, HTMLElement>()
      window.render = () => {
        const first = Math.max(0, Math.floor(view.scrollTop / 40) - 1)
        for (const [i, el] of made)
          if (i < first || i > first + 12) {
            el.remove()
            made.delete(i)
          }
        for (let i = first; i <= Math.min(999, first + 12); i++) {
          let el = made.get(i)
          if (!el) {
            made.set(i, (el = document.createElement('div')))
            el.dataset.index = String(i)
            el.style.cssText = `position:absolute;width:100%;height:40px;transform:translateY(${i * 40}px)`
            rows.append(el)
          }
          el.textContent = window.data[i]
        }
      }
      window.render()
      view.addEventListener('scroll', window.render)
      window.v = pointrix.virtualSortable(rows, {
        count: 1000,
        size: 40,
        onSortEnd: ({ oldIndex, newIndex }: any) => {
          window.log.push([oldIndex, newIndex])
          window.data.splice(newIndex, 0, ...window.data.splice(oldIndex, 1))
          window.render()
        },
      })
    }),
  )

  test('sort near by, and make room', async ({ page }) => {
    await press(page, 200, 150, [200, 235])
    // Row 2 is over row 4, and those between moved up.
    expect(
      await page.evaluate(() =>
        [2, 3, 4, 5].map((i) => document.querySelector<HTMLElement>(`[data-index="${i}"]`)!.style.translate),
      ),
    ).toEqual(['0px 80px', '0px -40px', '0px -40px', ''])
    await page.mouse.up()
    expect(await log(page)).toEqual([[2, 4]])
    expect(await page.evaluate(() => window.data.slice(1, 6))).toEqual(['row 1', 'row 3', 'row 4', 'row 2', 'row 5'])
    await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
    expect(await page.locator('[style*="translate:"]').count()).toBe(0)
  })

  test('go on when the row that is dragged has left the page', async ({ page }) => {
    await press(page, 200, 150, [200, 440])
    await expect.poll(() => page.evaluate(() => document.querySelector('#view')!.scrollTop)).toBeGreaterThan(1500)
    expect(await page.locator('[data-index="2"]:not(.pointrix-overlay)').count()).toBe(0)
    await page.mouse.move(200, 250, { steps: 4 })
    await frames(page)
    const under = await page.evaluate(() => (document.querySelector('#view')!.scrollTop + 200) / 40)
    await page.mouse.up()
    const [[from, to]] = await log(page)
    expect(from).toBe(2)
    expect(Math.abs(to - under)).toBeLessThan(1.5)
    expect(await page.evaluate((i) => window.data[i], to)).toBe('row 2')
    await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
  })

  test('sort with keys past the end of what is there, and keep the focus', async ({ page }) => {
    await page.locator('[data-index="1"]').focus()
    await page.keyboard.press('Space')
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown')
    await expect(page.locator('[aria-live]')).toHaveText('Moved to position 42 of 1000')
    await page.keyboard.press('Space')
    expect(await log(page)).toEqual([[1, 41]])
    await expect(page.locator('[data-index="41"]')).toBeFocused()
    await expect(page.locator('[data-index="41"]')).toHaveText('row 1')
    await expect(page.locator('[data-index="41"]')).toHaveAttribute('aria-setsize', '1000')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Escape')
    expect(await log(page)).toHaveLength(1)
  })
})

test.describe('from outside the page', () => {
  const send = (page: Page, type: string, target: string, files: Array<[string, string]>, text?: string) =>
    page.evaluate(
      ([kind, where, all, words]) => {
        const dataTransfer = new DataTransfer()
        for (const [name, mime] of all) dataTransfer.items.add(new File(['x'], name, { type: mime }))
        if (words) dataTransfer.setData('text/plain', words)
        const e = new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer, clientX: 150, clientY: 150 })
        document.querySelector(where)!.dispatchEvent(e)
        return e.defaultPrevented
      },
      [type, target, files, text] as const,
    )
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      box(100, 100).id = 'zone'
      box(300, 100).id = 'else'
      window.n = pointrix.nativeDrop('#zone', {
        accept: 'image/*,.pdf',
        types: ['text/plain'],
        activeClass: 'active',
        hoverClass: 'over',
        onDrop: ({ files, rejected, data, via }: any) =>
          window.log.push([
            via,
            files.map((f: File) => f.name),
            rejected.map((f: File) => f.name),
            data['text/plain'] ?? '',
          ]),
      })
    }),
  )

  test('takes files that fit, and tells of the others', async ({ page }) => {
    const files: Array<[string, string]> = [
      ['a.png', 'image/png'],
      ['b.PDF', 'application/pdf'],
      ['c.txt', 'text/plain'],
    ]
    expect(await send(page, 'dragover', '#else', files)).toBe(true)
    await expect(page.locator('#zone')).toHaveClass('box active')
    // One that misses the zone does not replace the page.
    expect(await send(page, 'drop', '#else', files)).toBe(true)
    expect(await log(page)).toEqual([])
    await send(page, 'dragover', '#zone', files)
    await expect(page.locator('#zone')).toHaveClass('box active over')
    await send(page, 'drop', '#zone', files)
    await expect.poll(() => log(page)).toEqual([['drop', ['a.png', 'b.PDF'], ['c.txt'], '']])
    await expect(page.locator('#zone')).toHaveClass('box')
    await send(page, 'dragover', '#zone', [], 'hello')
    await send(page, 'drop', '#zone', [], 'hello')
    await expect.poll(async () => (await log(page)).at(-1)).toEqual(['drop', [], [], 'hello'])
  })

  test('opens the file picker with a key', async ({ page }) => {
    await expect(page.locator('#zone')).toHaveRole('button')
    await page.locator('#zone').focus()
    const picker = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await picker).setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') }])
    await expect.poll(() => log(page)).toEqual([['pick', ['a.png'], [], '']])
    await page.evaluate(() => window.n.destroy())
    await expect(page.locator('#zone')).not.toHaveAttribute('role')
    expect(await send(page, 'dragover', '#else', [['a.png', 'image/png']])).toBe(false)
  })
})

test('a game controller finds things, picks up, moves and drops', async ({ page }) => {
  await page.evaluate(() => {
    window.pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }
    navigator.getGamepads = () => [window.pad]
    pointrix.draggable(box(100, 100))
    window.d = pointrix.draggable(box(300, 100), { onDragEnd: (e: any) => window.log.push(e.cancelled) })
    document.querySelector<HTMLElement>('.box')!.focus()
    window.stop = pointrix.gamepad()
  })
  const button = async (i: number) => {
    await page.evaluate((n) => (window.pad.buttons[n].pressed = true), i)
    await frames(page)
    await page.evaluate((n) => (window.pad.buttons[n].pressed = false), i)
    await frames(page)
  }
  await button(15)
  await expect(page.locator('.box').nth(1)).toBeFocused()
  await button(0)
  await page.evaluate(() => (window.pad.axes = [1, 0]))
  await expect.poll(async () => (await spot(page)).x).toBeGreaterThan(50)
  await page.evaluate(() => (window.pad.axes = [0, 0]))
  await button(0)
  expect(await log(page)).toEqual([false])
  await button(0)
  await button(1)
  expect(await log(page)).toEqual([false, true])
  await page.evaluate(() => window.stop())
})
