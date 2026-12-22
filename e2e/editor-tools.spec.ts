// What editors are made of: turning, choosing, aligning, moving together, panning and zooming, and things that are only drawn.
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

test.describe('rotatable', () => {
  const angle = (page: Page) => page.evaluate(() => Math.round(window.r.getAngle()))

  test('turns by a handle, past a full circle, and leaves the position alone', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(200, 200)
      el.innerHTML = '<b class="knob" style="position:absolute;left:40px;top:-40px;width:20px;height:20px"></b>'
      pointrix.draggable(el).setPosition(50, 0)
      window.r = pointrix.rotatable(el, { handle: '.knob' })
    })
    // Centre at 300, 250, knob above it.
    await press(page, 300, 170, [380, 250], [300, 330], [220, 250], [300, 170], [380, 250])
    await page.mouse.up()
    expect(await angle(page)).toBe(450)
    expect(await page.locator('.box').evaluate((el: HTMLElement) => el.style.transform)).toContain('50px')
    // The element itself still drags.
    await press(page, 300, 250, [330, 250])
    await page.mouse.up()
    expect(await angle(page)).toBe(450)
  })

  test('a draggable with handles is a group, so they can be reached inside', async ({ page }) => {
    const roles = await page.evaluate(() => {
      const make = () => {
        const el = box(0, 0)
        el.innerHTML = '<b class="knob">k</b>'
        return el
      }
      const [plain, first, last] = [box(0, 0), make(), make()]
      pointrix.draggable(plain)
      pointrix.draggable(first)
      pointrix.rotatable(first, { handle: '.knob' })
      pointrix.resizable(last, { edges: { right: '.knob' } })
      pointrix.draggable(last)
      return [plain, first, last].map((el) => el.getAttribute('role'))
    })
    expect(roles).toEqual(['button', 'group', 'group'])
  })

  test('snaps, goes the right way in a mirror, and back on Escape', async ({ page }) => {
    await page.evaluate(() => {
      const parent = box(0, 0, 'width:400px;height:400px;transform:scaleX(-1)')
      window.r = pointrix.rotatable(box(150, 150, '', parent), {
        snap: 15,
        onRotateEnd: (e: any) => window.log.push(e.deltaAngle),
      })
    })
    await press(page, 200, 160, [232, 170])
    expect(await angle(page)).toBe(-45)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await angle(page)).toBe(0)
    expect(await log(page)).toEqual([0])
  })

  test('arrows on the handle turn it, and it says how far', async ({ page }) => {
    await page.evaluate(() => {
      const el = box(100, 100)
      el.innerHTML = '<b class="knob">k</b>'
      window.r = pointrix.rotatable(el, { handle: '.knob' })
    })
    await page.locator('.knob').focus()
    for (const key of ['ArrowRight', 'ArrowRight', 'Shift+ArrowRight', 'ArrowLeft']) await page.keyboard.press(key)
    expect(await angle(page)).toBe(50)
    await expect(page.locator('[aria-live]')).toHaveText('50 degrees')
  })
})

test.describe('selectable', () => {
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      const stage = box(0, 0, 'width:600px;height:400px;background:#eee')
      for (const [i, x] of [50, 200, 350].entries()) {
        const el = box(x, 50, '', stage)
        el.classList.add('item')
        el.id = `i${i}`
      }
      window.s = pointrix.selectable(stage, {
        items: '.item',
        onSelect: (all: any[]) => window.log.push(all.map((e) => e.id).join('+')),
      })
    }),
  )
  const chosen = (page: Page) => page.locator('.selected').evaluateAll((all) => all.map((e) => e.id).join())

  test('by box, with Shift, by click, and by a click on nothing', async ({ page }) => {
    await press(page, 20, 200, [250, 100])
    expect(await chosen(page)).toBe('i0,i1')
    await page.mouse.up()
    await page.keyboard.down('Shift')
    await page.mouse.click(400, 100)
    expect(await chosen(page)).toBe('i0,i1,i2')
    await page.mouse.click(100, 100)
    await page.keyboard.up('Shift')
    expect(await chosen(page)).toBe('i1,i2')
    await page.mouse.click(400, 100)
    expect(await chosen(page)).toBe('i2')
    await page.mouse.click(500, 300)
    expect(await chosen(page)).toBe('')
    expect((await log(page)).at(-1)).toBe('')
  })

  test('handles named in ignoreFrom do not change what is chosen', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelector('#i0')!.innerHTML = '<b class="grip" style="position:absolute;inset:0">g</b>'
      window.s.updateOptions({ ignoreFrom: '.grip' })
      window.s.select([document.querySelector('#i0')])
    })
    await page.keyboard.down('Shift')
    await page.mouse.click(100, 100)
    await page.keyboard.up('Shift')
    expect(await chosen(page)).toBe('i0')
  })

  test('Escape gives back what was chosen before the box', async ({ page }) => {
    await page.mouse.click(400, 100)
    await press(page, 20, 200, [250, 100])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await chosen(page)).toBe('i2')
    expect(await page.locator('body > div[aria-hidden]').count()).toBe(0)
  })

  test('what is chosen moves together, stays chosen, and goes back together', async ({ page }) => {
    await page.evaluate(() => {
      const all = new Map()
      for (const el of document.querySelectorAll('.item'))
        all.set(
          el,
          pointrix.draggable(el, {
            modifiers: [
              pointrix.snapGrid({ x: 20, y: 20 }),
              pointrix.together(() => window.s.selected.filter((o: any) => o !== el).map((o: any) => all.get(o))),
            ],
          }),
        )
    })
    await press(page, 20, 200, [250, 100])
    await page.mouse.up()
    await press(page, 100, 100, [133, 151])
    const x = () => page.locator('.item').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().x)))
    expect(await x()).toEqual([90, 240, 350])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect.poll(x).toEqual([50, 200, 350])
    await press(page, 100, 100, [140, 100])
    await page.mouse.up()
    expect(await x()).toEqual([90, 240, 350])
    expect(await chosen(page)).toBe('i0,i1')
  })
})

test.describe('guides', () => {
  test('align edges and centres while dragging, also when the page is scaled', async ({ page }) => {
    await page.evaluate(() => {
      const stage = box(0, 0, 'width:800px;height:600px;transform:scale(.5);transform-origin:0 0;background:none')
      const other = box(400, 300, 'width:200px', stage)
      window.d = pointrix.draggable(box(0, 0, '', stage), {
        modifiers: [pointrix.guides({ targets: () => [other], onChange: (g: any) => (window.log = g) })],
      })
    })
    // On screen the other one spans 200 to 300, so its middle is at 250.
    await press(page, 25, 25, [252, 80])
    expect(await page.evaluate(() => window.d.getPosition())).toEqual({ x: 450, y: 110 })
    expect(await log(page)).toEqual([{ axis: 'x', kind: 'line', at: 250, from: 55, to: 200 }])
    await page.mouse.up()
    expect(await log(page)).toEqual([])
  })

  test('stop where the gaps to the neighbours are equal', async ({ page }) => {
    await page.evaluate(() => {
      const row = [0, 150, 700].map((x) => box(x, 300, 'width:100px;height:80px'))
      window.d = pointrix.draggable(box(300, 0, 'width:90px;height:60px'), {
        modifiers: [pointrix.guides({ targets: () => row, gaps: true, onChange: (g: any) => (window.log = g) })],
      })
    })
    const gaps = async () => (await log(page)).filter((g: any) => g.kind === 'gap').map((g: any) => [g.from, g.to])
    // 50 between the first two, so the next one belongs at 300.
    await press(page, 345, 30, [349, 342])
    expect(await page.evaluate(() => window.d.getPosition().x)).toBe(0)
    expect(await gaps()).toEqual([
      [250, 300],
      [100, 150],
    ])
    // Half way between 250 and 700 is 430 for one that is 90 wide.
    await page.mouse.move(478, 342, { steps: 5 })
    await frames(page)
    expect(await page.evaluate(() => window.d.getPosition().x)).toBe(130)
    expect(await gaps()).toEqual([
      [250, 430],
      [520, 700],
    ])
    await page.mouse.up()
    expect(await log(page)).toEqual([])
  })

  test('align the box around all that moves', async ({ page }) => {
    await page.evaluate(() => {
      const other = box(500, 0)
      const mate = box(150, 200)
      window.d = pointrix.draggable(box(0, 200), {
        modifiers: [pointrix.guides({ targets: () => [other], along: () => [mate] })],
      })
    })
    // Together they reach from 0 to 250, and the other one begins at 500.
    await press(page, 50, 250, [297, 300])
    await page.mouse.up()
    expect(await page.evaluate(() => window.d.getPosition().x)).toBe(250)
  })

  test('align the edge that is pulled while resizing', async ({ page }) => {
    await page.evaluate(() => {
      const other = box(300, 200)
      window.r = pointrix.resizable(box(0, 0), { modifiers: [pointrix.guides({ targets: () => [other] })] })
    })
    await press(page, 97, 50, [293, 50])
    await page.mouse.up()
    expect(await page.evaluate(() => window.r.getSize())).toEqual({ width: 300, height: 100 })
  })
})

test.describe('viewport', () => {
  test.beforeEach(({ page }) =>
    page.evaluate(() => {
      const host = box(100, 100, 'width:400px;height:300px;overflow:hidden;background:#eee')
      const content = box(0, 0, 'width:0;height:0', host)
      window.item = box(50, 50, '', content)
      window.v = pointrix.viewport(host, { content, momentum: false })
      window.d = pointrix.draggable(window.item)
    }),
  )
  const view = (page: Page) => page.evaluate(() => ({ ...window.v.view }))

  test('the wheel pans, and with Ctrl it zooms where the pointer is', async ({ page }) => {
    await page.mouse.move(200, 200)
    await page.mouse.wheel(30, 40)
    await expect.poll(() => view(page)).toEqual({ x: -30, y: -40, scale: 1 })
    const before = await page.evaluate(() => window.v.toContent(200, 200))
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -40)
    await page.keyboard.up('Control')
    await expect.poll(async () => (await view(page)).scale).toBeGreaterThan(1.3)
    const after = await page.evaluate(() => window.v.toContent(200, 200))
    expect(after.x).toBeCloseTo(before.x, 3)
    expect(after.y).toBeCloseTo(before.y, 3)
    // What is in there still follows the pointer.
    const r = (await page.evaluate(() => window.item.getBoundingClientRect().toJSON())) as DOMRect
    await press(page, r.x + 60, r.y + 60, [r.x + 120, r.y + 80])
    const now = (await page.evaluate(() => window.item.getBoundingClientRect().toJSON())) as DOMRect
    expect([Math.round(now.x - r.x), Math.round(now.y - r.y)]).toEqual([60, 20])
    await page.mouse.up()
  })

  test('the space bar and the middle button pan, even on something draggable', async ({ page }) => {
    await page.mouse.move(180, 180)
    await page.keyboard.down('Space')
    await press(page, 180, 180, [230, 200])
    await page.mouse.up()
    await page.keyboard.up('Space')
    expect(await view(page)).toEqual({ x: 50, y: 20, scale: 1 })
    await page.mouse.move(230, 200)
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(210, 200, { steps: 4 })
    await page.mouse.up({ button: 'middle' })
    expect(await view(page)).toEqual({ x: 30, y: 20, scale: 1 })
    expect(await page.evaluate(() => window.d.getPosition())).toEqual({ x: 0, y: 0 })
  })

  test('it can be switched off, and be given other limits', async ({ page }) => {
    await page.evaluate(() => (window.v.enabled = false))
    await page.mouse.move(400, 300)
    await page.mouse.wheel(0, 50)
    await page.waitForTimeout(100)
    expect(await view(page)).toEqual({ x: 0, y: 0, scale: 1 })
    await page.evaluate(() => {
      window.v.enabled = true
      window.v.updateOptions({ max: 0.5 })
    })
    expect((await view(page)).scale).toBe(0.5)
  })

  test('fit shows all of a part in the middle', async ({ page }) => {
    await page.evaluate(() => window.v.fit({ x: 100, y: 100, width: 800, height: 200 }, 0))
    expect(await view(page)).toEqual({ x: -50, y: 50, scale: 0.5 })
  })
})

test.describe('canvasDrag', () => {
  const build = (css: string, options: object) => {
    const canvas = document.createElement('canvas')
    canvas.style.cssText = `position:absolute;left:100px;top:100px;width:400px;height:300px;${css}`
    document.body.append(canvas)
    window.things = [
      { id: 'a', x: 20, y: 20 },
      { id: 'b', x: 100, y: 20 },
    ]
    window.c = pointrix.canvasDrag(canvas, {
      pick: (p: any) => window.things.findLast((t: any) => Math.abs(t.x - p.x) < 15 && Math.abs(t.y - p.y) < 15),
      render: ({ x, y }: any, t: any) => Object.assign(t, { x, y }),
      onDragStart: (e: any) => window.log.push(e.object.id),
      ...options,
    })
  }
  /** Options as code, because some are functions. */
  const setup = (page: Page, css: string, options: string) =>
    page.evaluate(`(${build})(${JSON.stringify(css)}, ${options})`)
  const things = (page: Page) => page.evaluate(() => window.things.map((t: any) => [Math.round(t.x), Math.round(t.y)]))

  test('moves what is under the pointer, and leaves the rest', async ({ page }) => {
    await setup(page, '', '{ grid: { x: 10, y: 10 }, bounds: { right: 180 } }')
    await press(page, 202, 122, [243, 160])
    await page.mouse.up()
    expect(await things(page)).toEqual([
      [20, 20],
      [140, 60],
    ])
    await press(page, 300, 300, [320, 320])
    await page.mouse.up()
    expect(await log(page)).toEqual(['b'])
    await press(page, 240, 160, [450, 160])
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await things(page)).toEqual([
      [20, 20],
      [140, 60],
    ])
    const cursor = () => page.locator('canvas').evaluate((el) => el.style.cursor)
    await page.mouse.move(120, 120)
    expect(await cursor()).toBe('grab')
    await page.mouse.move(400, 300)
    expect(await cursor()).toBe('')
  })

  test('goes through a camera that scales and turns, on a canvas that is scaled itself', async ({ page }) => {
    // Turned by a right angle and twice as large, with the corner at 200, 50.
    await setup(
      page,
      'transform:scale(.5);transform-origin:0 0',
      '{ camera: () => ({ a: 0, b: 2, c: -2, d: 0, e: 200, f: 50 }) }',
    )
    // a at 20, 20 is drawn at 160, 90, and so seen at 180, 145.
    await press(page, 180, 145, [200, 155])
    await page.mouse.up()
    expect(await things(page)).toEqual([
      [30, 0],
      [100, 20],
    ])
  })

  test('options can change, and the events go on naming the object', async ({ page }) => {
    await setup(page, '', '{}')
    await page.evaluate(() =>
      window.c.updateOptions({ axis: 'x', onDragEnd: (e: any) => window.log.push(`${e.object.id} ${e.x}`) }),
    )
    await press(page, 200, 120, [240, 170])
    await page.mouse.up()
    expect(await things(page)).toEqual([
      [20, 20],
      [140, 20],
    ])
    expect(await log(page)).toEqual(['b', 'b 140'])
  })

  test('can be driven by keys, and coasts', async ({ page }) => {
    await setup(page, '', '{ momentum: true, onDragSettle: (p, t) => window.log.push(t.id + " rests") }')
    await page.evaluate(() => {
      window.c.grab(window.things[0])
      window.c.moveBy(0, 40)
      window.c.release()
    })
    expect(await things(page)).toEqual([
      [20, 60],
      [100, 20],
    ])
    await page.mouse.move(200, 120)
    await page.mouse.down()
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(200 + i * 12, 120)
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    await page.mouse.up()
    await expect.poll(() => log(page), { timeout: 6000 }).toEqual(['a', 'a rests', 'b', 'b rests'])
    expect((await things(page))[1][0]).toBeGreaterThan(180)
  })
})

test.describe('a pivot', () => {
  /** Where the middle, and a place given as shares of the size, are on screen. */
  const at = (page: Page, x: number, y: number) =>
    page.evaluate(
      ([sx, sy]) => {
        const dot = document.createElement('i')
        dot.style.cssText = `position:absolute;width:0;height:0;left:${sx * 100}%;top:${sy * 100}%`
        window.el.append(dot)
        const r = dot.getBoundingClientRect()
        dot.remove()
        return [Math.round(r.x), Math.round(r.y)]
      },
      [x, y],
    )
  const near = (a: number[], b: number[]) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(2.5)

  test('an element that was moved turns around its own centre, also with a rotate property', async ({ page }) => {
    for (const css of ['', 'rotate:30deg', 'transform:rotate(30deg)', 'rotate:30deg;transform:translate(40px,20px)']) {
      await page.evaluate((own) => {
        window.el?.remove()
        window.el = box(200, 200, own)
        window.d = pointrix.draggable(window.el)
        window.r = pointrix.rotatable(window.el)
      }, css)
      expect(Math.round(await page.evaluate(() => window.r.getAngle()))).toBe(css ? 30 : 0)
      await page.evaluate(() => window.d.setPosition(100, 30))
      const before = await at(page, 0.5, 0.5)
      await page.evaluate(() => window.r.setAngle(75))
      near(await at(page, 0.5, 0.5), before)
      await page.evaluate(() => window.r.setAngle(-200))
      near(await at(page, 0.5, 0.5), before)
    }
  })

  for (const [name, parent] of [
    ['plain', ''],
    ['scaled and turned', 'transform:scale(.8) rotate(25deg)'],
    ['mirrored', 'transform:scaleX(-1)'],
  ])
    test(`moves without moving the element, and is what it turns around: ${name}`, async ({ page }) => {
      await page.evaluate((css) => {
        const outer = box(150, 150, `width:400px;height:300px;background:none;${css}`)
        window.el = box(120, 100, 'width:160px;height:100px', outer)
        window.el.innerHTML =
          '<b class="knob" style="position:absolute;left:70px;top:-40px;width:20px;height:20px"></b>' +
          '<b class="pivot" style="position:absolute;width:20px;height:20px;margin:-10px"></b>'
        pointrix.draggable(window.el).setPosition(30, 10)
        window.r = pointrix.rotatable(window.el, {
          handle: '.knob',
          pivotHandle: '.pivot',
          onRotateStart: () => window.log.push('turn'),
          onPivotEnd: (e: any) => window.log.push([e.pivot.x, e.pivot.y]),
        })
        window.r.setAngle(35)
      }, parent)
      const corners = async () => [await at(page, 0, 0), await at(page, 1, 1)]
      const before = await corners()
      const [from, to] = [await at(page, 0.5, 0.5), await at(page, 1, 1)]
      // Close to the corner is on it.
      await press(page, from[0], from[1], [to[0] + 3, to[1] + 2])
      await page.mouse.up()
      expect(await log(page)).toEqual([[1, 1]])
      for (const [i, c] of (await corners()).entries()) near(c, before[i])

      const knob = (await page.locator('.knob').boundingBox())!
      const grip = [knob.x + knob.width / 2, knob.y + knob.height / 2]
      const pivot = await at(page, 1, 1)
      await press(page, grip[0], grip[1], [2 * pivot[0] - grip[0], 2 * pivot[1] - grip[1]])
      near(await at(page, 1, 1), pivot)
      const other = await at(page, 0, 0)
      near(other, [2 * pivot[0] - before[0][0], 2 * pivot[1] - before[0][1]])
      await page.keyboard.press('Escape')
      await page.mouse.up()
      for (const [i, c] of (await corners()).entries()) near(c, before[i])
    })

  test('stays put while resizing from it, at any angle, and lines up with guides', async ({ page }) => {
    for (const angle of [0, 40]) {
      await page.evaluate((a) => {
        window.el?.remove()
        window.el = box(200, 200, 'width:200px;height:100px')
        window.el.innerHTML =
          '<b class="grip" style="position:absolute;right:-10px;top:40px;width:20px;height:20px"></b>'
        window.r = pointrix.rotatable(window.el, { handle: '.none' })
        window.r.setAngle(a)
        window.r.setPivot(0.25, 0.5)
        window.other ??= box(460, 420, 'width:50px;height:50px')
        window.z = pointrix.resizable(window.el, {
          edges: { right: '.grip' },
          fromPivot: true,
          modifiers: [pointrix.guides({ targets: () => [window.other] })],
        })
      }, angle)
      const pivot = await at(page, 0.25, 0.5)
      const [right, middle] = [await at(page, 1, 0.5), await at(page, 0.5, 0.5)]
      const by = [(right[0] - middle[0]) * 0.57, (right[1] - middle[1]) * 0.57]
      await press(page, right[0], right[1], [right[0] + by[0], right[1] + by[1]])
      await page.mouse.up()
      near(await at(page, 0.25, 0.5), pivot)
      // Level, it jumps the last pixels to the line at 460.
      if (!angle) expect((await at(page, 1, 0.5))[0]).toBe(460)
      else near(await at(page, 1, 0.5), [right[0] + by[0], right[1] + by[1]])
    }
  })

  test('goes by arrows, says where it is, and a position is right after resizing', async ({ page }) => {
    await page.evaluate(() => {
      window.el = box(200, 200)
      window.el.innerHTML = '<b class="pivot">p</b><b class="grip">g</b>'
      window.d = pointrix.draggable(window.el)
      window.d.setPosition(10, 0)
      window.r = pointrix.rotatable(window.el, { handle: '.none', pivotHandle: '.pivot' })
      pointrix.resizable(window.el, { edges: { left: '.grip' } })
    })
    await page.locator('.pivot').focus()
    for (const key of ['Shift+ArrowRight', 'Shift+ArrowRight', 'ArrowUp']) await page.keyboard.press(key)
    expect(await page.evaluate(() => window.r.getPivot())).toEqual({ x: 1, y: 0.45 })
    await expect(page.locator('[aria-live]')).toHaveText('Pivot 100% across, 45% down')
    await page.locator('.grip').focus()
    await page.keyboard.press('ArrowLeft')
    expect(await page.evaluate(() => window.d.getPosition().x)).toBe(0)
  })
})

test('Shift keeps the proportions and Alt goes from the centre, as soon as they are pressed', async ({ page }) => {
  await page.evaluate(() => {
    window.el = box(200, 200, 'width:200px;height:100px')
    pointrix.resizable(window.el, {
      aspectRatio: (e: any) => e.shiftKey && 'preserve',
      fromPivot: (e: any) => e.altKey || 'across',
      modifiers: [pointrix.guides({ targets: () => [window.other] })],
    })
    window.other = box(503, 500, 'width:50px;height:50px')
  })
  const rect = () =>
    page.evaluate(() => {
      const r = window.el.getBoundingClientRect()
      return [r.left, r.top, r.width, r.height].map(Math.round)
    })
  await press(page, 398, 250, [438, 250])
  expect(await rect()).toEqual([200, 200, 240, 100])
  // The pointer does not move from here on.
  await page.keyboard.down('Shift')
  await frames(page)
  expect(await rect()).toEqual([200, 190, 240, 120])
  await page.keyboard.down('Alt')
  await frames(page)
  expect(await rect()).toEqual([160, 180, 280, 140])
  await page.keyboard.up('Alt')
  await page.keyboard.up('Shift')
  await frames(page)
  expect(await rect()).toEqual([200, 200, 240, 100])
  // Pulled on to a line, the other side goes along.
  await page.keyboard.down('Shift')
  await page.mouse.move(498, 250, { steps: 4 })
  await frames(page)
  expect(await rect()).toEqual([200, 174, 303, 152])
  await page.mouse.up()
  await page.keyboard.up('Shift')
})
