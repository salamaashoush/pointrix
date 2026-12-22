// Drawn things: everything that works with elements works with a scene. And lining up, for both.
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
const things = (page: Page) =>
  page.evaluate(() =>
    window.things.map((t: any) => [t.x, t.y, t.width, t.height, t.angle].map((n: number) => Math.round(n * 10) / 10)),
  )

/** A stage of 600 by 400 at 100, 50, with a canvas, and a layer for the frame that has the same camera. */
const setup = (page: Page, scale = 1, shift = 0, css = '') =>
  page.evaluate(
    ([zoom, by, own]) => {
      const stage = box(100, 50, `width:600px;height:400px;background:#eee;${own}`)
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'position:absolute;left:0;top:0;width:600px;height:400px'
      const layer = document.createElement('div')
      layer.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;transform:translate(${by}px,${by}px) scale(${zoom})`
      const frame = document.createElement('div')
      frame.style.pointerEvents = 'none'
      frame.innerHTML =
        '<b class="corner" style="pointer-events:auto;position:absolute;right:-5px;bottom:-5px;width:10px;height:10px"></b><b class="knob" style="pointer-events:auto;position:absolute;left:50%;top:-30px;width:10px;height:10px;margin-left:-5px"></b>'
      stage.append(canvas, layer)
      layer.append(frame)
      window.stage = stage
      window.things = [
        { name: 'a', x: 50, y: 50, width: 100, height: 60, angle: 0 },
        { name: 'b', x: 250, y: 100, width: 60, height: 60, angle: 0 },
        { name: 'c', x: 400, y: 220, width: 80, height: 40, angle: 90 },
      ]
      window.draws = 0
      window.scene = pointrix.scene(canvas, {
        objects: () => window.things,
        camera: () => ({ a: zoom, b: 0, c: 0, d: zoom, e: by, f: by }),
        draw: () => (window.draws++, window.log.push('draw')),
        label: (t: any) => t.name,
        onFocus: (t: any) => window.log.push(`focus ${t?.name ?? 'none'}`),
      })
      window.lines = []
      window.snap = true
      addEventListener('pointerdown', (e) => (window.id = e.pointerId), true)
      const guides = () =>
        pointrix.when(
          () => window.snap,
          pointrix.guides({
            targets: () =>
              window.things.filter((t: any) => !window.sel.selected.includes(t)).map((t: any) => window.scene.rect(t)),
            onChange: (all: any) => (window.lines = all.map((g: any) => ({ ...g }))),
          }),
        )
      window.sel = pointrix.selectable(stage, {
        items: window.scene,
        ignoreFrom: '.corner, .knob',
        onSelect: () => window.g?.refresh(),
      })
      window.drag = pointrix.canvasDrag(window.scene, {
        modifiers: [guides(), pointrix.together(() => window.sel.selected.map((t: any) => window.scene.mover(t)))],
        onDragMove: () => (window.log.push('move'), window.g.refresh()),
      })
      window.g = pointrix.group(frame, {
        scene: window.scene,
        items: () => window.sel.selected,
        drag: false,
        resize: { edges: { right: '.corner', bottom: '.corner' }, modifiers: [guides()] },
        rotate: { handle: '.knob' },
        onGroupEnd: (e: any) => window.log.push(`${e.kind} ${e.items.map((i: any) => i.item.name)}`),
      })
      window.log = []
    },
    [scale, shift, css] as const,
  )

for (const [name, scale, shift, css] of [
  ['plain', 1, 0, ''],
  ['zoomed and panned', 1.5, 20, ''],
  ['on a page that is turned', 1, 0, 'transform:rotate(90deg)'],
] as const)
  test(`knows where a thing is on the screen, and what is there: ${name}`, async ({ page }) => {
    await setup(page, scale, shift, css)
    const wrong = await page.evaluate(() => {
      const bad: string[] = []
      for (const t of window.things) {
        const r = window.scene.rect(t)
        const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
        // On a turned page only the box can be told, as the pointer itself is read without turns.
        if (!window.stage.style.transform && window.scene.at(x, y) !== t) bad.push(`${t.name} not at its middle`)
        if (!window.stage.style.transform && window.scene.at(r.x - 2, y) === t) bad.push(`${t.name} beside itself`)
        // An element of the same size in the same place says the same.
        const layer = window.stage.querySelector('div')
        const el = box(t.x, t.y, `width:${t.width}px;height:${t.height}px;transform:rotate(${t.angle}deg)`, layer)
        const q = el.getBoundingClientRect()
        el.remove()
        for (const k of ['x', 'y', 'width', 'height'] as const)
          if (Math.abs(q[k] - r[k]) > 0.6) bad.push(`${t.name} ${k} ${r[k]} and not ${q[k]}`)
      }
      return bad
    })
    expect(wrong).toEqual([])
  })

for (const [scale, shift] of [
  [1, 0],
  [1.5, 20],
])
  test(`drags, chooses, resizes and turns what is drawn, at ${scale}`, async ({ page }) => {
    await setup(page, scale, shift)
    await page.evaluate(() => (window.snap = false))
    // Half a pixel is lost where a browser tells of whole ones only.
    const near = (got: number[], want: number[]) => {
      for (const [i, n] of want.entries()) expect(Math.abs(got[i] - n)).toBeLessThan(0.75)
    }
    const at = (x: number, y: number): [number, number] => [100 + shift + x * scale, 50 + shift + y * scale]
    // One alone.
    await press(page, ...at(100, 80), at(130, 95))
    await page.mouse.up()
    near((await things(page))[0], [80, 65, 100, 60, 0])
    // A box around two, and one of them takes the other along.
    await press(page, ...at(20, 20), at(330, 180))
    await page.mouse.up()
    expect(await page.evaluate(() => window.sel.selected.map((t: any) => t.name))).toEqual(['a', 'b'])
    await press(page, ...at(130, 95), at(140, 107))
    await page.mouse.up()
    const moved = await things(page)
    near(moved[0], [90, 77, 100, 60, 0])
    near(moved[1], [260, 112, 60, 60, 0])
    // The frame lies around both, from 90, 77 to 320, 172. Twice as wide.
    await press(page, ...at(320, 172), at(550, 172))
    await page.mouse.up()
    const wide = await things(page)
    near(wide[0], [90, 77, 200, 60, 0])
    near(wide[1], [430, 112, 120, 60, 0])
    await page.evaluate(() => window.sel.select([window.things[0]]))
    // A quarter turn around the middle at 190, 107.
    await press(page, ...at(190, 52), at(260, 60), at(290, 107))
    await page.mouse.up()
    const [turned] = await things(page)
    near(turned, [90, 77, 200, 60])
    expect(Math.abs(turned[4] - 90)).toBeLessThan(2)
    expect((await page.evaluate(() => window.log)).filter((l: string) => / /.test(l))).toEqual([
      'resize a,b',
      'rotate a',
    ])
  })

test('draws once, in the same frame as things move', async ({ page }) => {
  await setup(page)
  await page.mouse.move(200, 130)
  await page.mouse.down()
  await page.mouse.move(210, 130)
  await frames(page)
  const seen = await page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        window.log = []
        let n = 0
        const step = () => {
          window.log.push('frame')
          if (++n > 5) {
            done(window.log)
            return
          }
          // Three events in one frame.
          for (let k = 0; k < 3; k++)
            document.dispatchEvent(
              new PointerEvent('pointermove', {
                pointerId: window.id,
                pointerType: 'mouse',
                buttons: 1,
                clientX: 215 + n * 9 + k,
                clientY: 140,
                bubbles: true,
              }),
            )
          requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      }),
  )
  await page.mouse.up()
  // Between two frames: one move, and then its drawing. Never a drawing that belongs to the move before.
  const text = seen.join(' ')
  expect(text).not.toMatch(/draw move|move move|draw draw/)
  expect(text.match(/move draw/g)!.length).toBeGreaterThanOrEqual(4)
})

test('lines up with other drawn things, and lets go', async ({ page }) => {
  await setup(page)
  // The left side of a comes near that of b, at 250.
  await press(page, 200, 130, [396, 330])
  let now = await page.evaluate(() => ({ x: window.things[0].x, lines: window.lines }))
  expect(now.x).toBeCloseTo(250, 1)
  expect(now.lines.filter((l: any) => l.axis === 'x').map((l: any) => Math.round(l.at))).toContain(350)
  await page.mouse.move(420, 330)
  await frames(page)
  now = await page.evaluate(() => ({ x: window.things[0].x, lines: window.lines }))
  expect(now.x).toBeCloseTo(270, 1)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect((await things(page))[0]).toEqual([50, 50, 100, 60, 0])
})

test('has a button for each thing, which arrow keys move', async ({ page }) => {
  await setup(page)
  const names = () => page.locator('canvas button').allTextContents()
  expect(await names()).toEqual(['a', 'b', 'c'])
  await page.locator('canvas button', { hasText: 'b' }).focus()
  for (const key of ['ArrowRight', 'ArrowRight', 'Shift+ArrowUp']) await page.keyboard.press(key)
  expect((await things(page))[1]).toEqual([270, 50, 60, 60, 0])
  expect((await page.evaluate(() => window.log)).filter((l: string) => l.startsWith('focus'))).toEqual(['focus b'])
  // They follow what there is, and the focus stays.
  await page.evaluate(() => {
    window.things.shift()
    window.things.push({ name: 'd', x: 0, y: 0, width: 9, height: 9, angle: 0 })
    window.scene.redraw()
  })
  await frames(page)
  expect(await names()).toEqual(['b', 'c', 'd'])
  await expect(page.locator('canvas button', { hasText: 'b' })).toBeFocused()
  await page.evaluate(() => window.scene.destroy())
  expect(await names()).toEqual([])
})

test.describe('arranging', () => {
  test('lines up and spreads out drawn things, and tells', async ({ page }) => {
    await setup(page)
    await page.evaluate(() => {
      window.sel.select(window.things)
      window.g.arrange(pointrix.align('left'))
    })
    // c stands on its end: 40 wide and 80 high around 440, 240.
    expect((await things(page)).map((t: number[]) => t[0])).toEqual([50, 50, 30])
    await page.evaluate(() => window.g.arrange(pointrix.distribute('y')))
    // From 50 to 280 there are 60, 60 and 80 of them, which leaves two gaps of 15.
    expect((await things(page)).map((t: number[]) => t[1])).toEqual([50, 125, 220])
    expect((await page.evaluate(() => window.log)).filter((l: string) => l.startsWith('arrange'))).toEqual([
      'arrange a,b,c',
      'arrange a,b,c',
    ])
  })

  test('does the same with elements, and with only numbers', async ({ page }) => {
    const found = await page.evaluate(() => {
      const stage = box(0, 0, 'width:900px;height:600px;background:none')
      const all = [
        box(10, 10, '', stage),
        box(300, 50, 'width:40px;height:40px;transform:rotate(45deg)', stage),
        box(700, 90, '', stage),
      ]
      const frame = document.createElement('div')
      stage.append(frame)
      const g = pointrix.group(frame, { items: () => all })
      const rects = () => all.map((e) => e.getBoundingClientRect())
      const out: Record<string, number[]> = {}
      g.arrange(pointrix.align('bottom'))
      out.bottom = rects().map((r) => Math.round(r.bottom))
      g.arrange(pointrix.align('middle', { x: 0, y: 0, width: 900, height: 600 }))
      out.middle = rects().map((r) => Math.round(r.y + r.height / 2))
      g.arrange(pointrix.distribute('x'))
      const r = rects()
      out.gaps = [r[1].left - r[0].right, r[2].left - r[1].right].map(Math.round)
      g.arrange(pointrix.distribute('x', { gap: 16 }))
      const q = rects()
      out.fixed = [q[1].left - q[0].right, q[2].left - q[1].right].map(Math.round)
      out.frame = [Math.round(frame.getBoundingClientRect().width)]
      return {
        out,
        none: pointrix.align('left')([]),
        two: pointrix.distribute('x')([
          { x: 0, y: 0, width: 5, height: 5 },
          { x: 9, y: 0, width: 5, height: 5 },
        ]),
      }
    })
    expect(found.out.bottom).toEqual([190, 190, 190])
    expect(found.out.middle).toEqual([300, 300, 300])
    expect(found.out.gaps[0]).toBe(found.out.gaps[1])
    expect(found.out.fixed).toEqual([16, 16])
    expect(found.out.frame[0]).toBe(Math.round(100 + 16 + 40 * Math.SQRT2 + 16 + 100))
    expect(found.none).toEqual([])
    expect(found.two).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ])
  })
})
