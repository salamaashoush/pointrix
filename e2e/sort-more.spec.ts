import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

const FIRST = Number(process.env.SEED ?? 1)
const RUNS = Number(process.env.RUNS ?? 10)
function random(seed: number) {
  let a = seed * 0x9e3779b1
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  return { int, maybe: (p: number) => next() < p, pick: <T>(of: readonly T[]) => of[int(0, of.length - 1)] }
}
const frame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const centre = (page: Page, id: string) =>
  page.locator('#' + id).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
  test(`index follows the centre ${seed}`, async ({ page }) => {
    const r = random(seed)
    const axis = r.pick(['x', 'y'] as const)
    const n = r.int(2, 9)
    const sizes = Array.from({ length: n }, () => r.int(20, 70))
    const scale = r.pick([1, 1, 0.5, 1.5])
    const spec = { axis, sizes, scale, rtl: r.maybe(0.5), reverse: r.maybe(0.3), gap: r.pick([0, 9]) }
    await page.evaluate((c) => {
      const ul = list(
        'ABCDEFGHI'.slice(0, c.sizes.length),
        `position:absolute;left:40px;top:40px;width:${c.axis === 'x' ? 620 : 200}px;${c.axis === 'y' ? 'height:640px;' : ''}display:flex;gap:${c.gap}px;flex-direction:${c.axis === 'x' ? 'row' : 'column'}${c.reverse ? '-reverse' : ''};direction:${c.rtl ? 'rtl' : 'ltr'};transform:scale(${c.scale});transform-origin:0 0`,
      )
      c.sizes.forEach((s, i) => ((ul.children[i] as HTMLElement).style[c.axis === 'x' ? 'width' : 'height'] = `${s}px`))
      pointrix.sortable(ul, { axis: c.axis, animationDuration: 0, autoScroll: false })
    }, spec)
    for (let i = 0; i < 6; i++) {
      const at = await page.evaluate(() =>
        [...document.querySelectorAll('li')].map((el) => {
          const q = el.getBoundingClientRect()
          return [el.id, q.x + q.width / 2, q.y + q.height / 2] as const
        }),
      )
      const own = r.int(0, n - 1)
      const [id, x, y] = at[own]
      if (y > 690 || x > 990 || x < 5 || y < 5) continue
      const from = axis === 'x' ? x : y
      const d = Math.max(5, Math.min(axis === 'x' ? 990 : 690, from + r.int(-300, 300) * scale)) - from
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(axis === 'x' ? x + d : x + 5, axis === 'x' ? y + 5 : y + d, { steps: 3 })
      await frame(page)
      const c = (await centre(page, id))[axis]
      await page.mouse.up()
      await frame(page)
      const k = axis === 'x' ? 1 : 2
      const others = at.filter((q) => q[0] !== id)
      const towards = n > 1 && at[0][k] > at[n - 1][k] ? -1 : 1
      const want = others.map((q) => q[0])
      if (others.some((q) => Math.abs(q[k] - c) < 0.6)) {
        return
      }
      want.splice(others.filter((q) => (c - q[k]) * towards > 0).length, 0, id)
      const got = await page.locator('li').evaluateAll((e) => e.map((q) => q.id))
      expect(got, JSON.stringify({ spec, id, d, at, c })).toEqual(want)
    }
  })

  test(`grids are steady ${seed}`, async ({ page }) => {
    const r = random(seed + 5000)
    const spec = {
      rtl: r.maybe(0.5),
      a: r.int(1, 9),
      b: r.int(0, 9),
      gap: r.pick([0, 9]),
      mixed: r.maybe(0.5),
      sizes: Array.from({ length: 18 }, () => r.int(30, 90)),
    }
    await page.evaluate((c) => {
      ;['ABCDEFGHI'.slice(0, c.a), 'abcdefghi'.slice(0, c.b)].forEach((l, i) => {
        const ul = list(
          l,
          `position:absolute;left:${40 + i * 300}px;top:40px;width:220px;height:400px;display:flex;flex-wrap:wrap;align-content:flex-start;gap:${c.gap}px;direction:${c.rtl ? 'rtl' : 'ltr'}`,
        )
        ;[...ul.children].forEach(
          (li: any, j) =>
            (li.style.cssText = `width:${c.mixed ? c.sizes[i * 9 + j] : 50}px;height:50px;background:#ccc`),
        )
        pointrix.sortable(ul, { axis: 'xy', group: 'g', animationDuration: 0 })
      })
    }, spec)
    const id = 'ABCDEFGHI'[r.int(0, spec.a - 1)]
    const at = await centre(page, id)
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    for (let i = 0; i < 12; i++) {
      const x = 340 + r.int(5, 215)
      const y = 40 + r.int(5, 250)
      await page.mouse.move(x, y, { steps: 2 })
      await frame(page)
      const seen: number[] = []
      for (let j = 0; j < 5; j++) {
        await page.mouse.move(x + (j % 2) * 0.5, y)
        await frame(page)
        seen.push(
          await page.evaluate(() => {
            const p = document.querySelector('.sortable-placeholder')
            return p ? [...p.parentElement!.children].indexOf(p) : -1
          }),
        )
      }
      expect.soft(new Set(seen).size, JSON.stringify({ spec, id, x, y, seen })).toBe(1)
    }
    await page.mouse.up()
  })

  test(`kanban ${seed}`, async ({ page }) => {
    const r = random(seed + 9000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const model: Record<string, string[]> = { board: ['a', 'b', 'c'] }
    let n = 0
    for (const col of model.board) model[col] = Array.from({ length: r.int(0, 5) }, () => `k${n++}`)
    const same = r.maybe(0.5)
    await page.evaluate(
      ({ m, h }) => {
        const make = (id: string, tag: string, css: string, parent: Element) => {
          const el = document.createElement(tag)
          el.id = id
          el.style.cssText = css
          parent.append(el)
          return el
        }
        const board = make(
          'board',
          'main',
          'position:absolute;left:20px;top:20px;display:flex;gap:20px;align-items:flex-start',
          document.body,
        )
        for (const col of m.board) {
          const c = make(col, 'section', 'width:200px;background:#ddd;padding:40px 10px 10px', board)
          const cards = make(`cards-${col}`, 'div', 'min-height:60px;display:flex;flex-direction:column;gap:8px', c)
          for (const k of m[col]) make(k, 'article', 'height:40px;background:#fff', cards)
        }
        const options = { animationDuration: 0 }
        window.all = [pointrix.sortable(board, { ...options, axis: 'x', group: h ? 'columns' : undefined })]
        for (const col of m.board) window.all.push(pointrix.sortable(`#cards-${col}`, { ...options, group: 'cards' }))
      },
      { m: model, h: same },
    )
    for (let i = 0; i < 8; i++) {
      const read = () =>
        page.evaluate(() => {
          const ids = (el: Element) => [...el.children].map((q) => q.id)
          const board = document.getElementById('board')!
          return {
            board: ids(board),
            ...Object.fromEntries(ids(board).map((c) => [c, ids(document.getElementById(`cards-${c}`)!)])),
          } as Record<string, string[]>
        })
      const column = r.maybe(0.35)
      const from = r.pick(model.board)
      if (column) {
        const to = r.int(0, 2)
        const own = model.board.indexOf(from)
        const a = await centre(page, from)
        const top = 40
        const target = await centre(page, model.board[to])
        await page.mouse.move(a.x, top)
        await page.mouse.down()
        await page.mouse.move(target.x + (to > own ? 5 : to < own ? -5 : 0), top, { steps: 4 })
        await page.mouse.up()
        model.board.splice(to, 0, ...model.board.splice(own, 1))
      } else if (model[from].length) {
        const card = r.pick(model[from])
        const to = r.pick(model.board)
        const a = await centre(page, card)
        const zone = await centre(page, `cards-${to}`)
        await page.mouse.move(a.x, a.y)
        await page.mouse.down()
        const y = 65 + r.int(0, 48 * model[to].length)
        await page.mouse.move(zone.x, Math.max(63, Math.min(y, 60 + Math.max(60, 48 * model[to].length - 8) - 3)), {
          steps: 4,
        })
        await frame(page)
        const index = await page.evaluate(() => {
          const p = document.querySelector('.sortable-placeholder')
          return p ? [...p.parentElement!.children].indexOf(p) : -1
        })
        await page.mouse.up()
        const got = await read()
        model[from].splice(model[from].indexOf(card), 1)
        model[to].splice(to === from ? got[to].indexOf(card) : index, 0, card)
      }
      await frame(page)
      expect(errors).toEqual([])
      expect(await read()).toEqual(model)
      expect(await page.locator('.sortable-placeholder,.sortable-hover,.sortable-dragging').count()).toBe(0)
    }
  })

  test(`auto-scroll lands under the pointer ${seed}`, async ({ page }) => {
    const r = random(seed + 7000)
    const spec = {
      axis: r.pick(['x', 'y'] as const),
      rtl: r.maybe(0.5),
      sizes: Array.from({ length: 26 }, () => r.int(25, 60)),
      page: r.maybe(0.3),
    }
    await page.evaluate((c) => {
      const x = c.axis === 'x'
      const ul = list(
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        `${c.page && !x ? '' : `overflow:auto;${x ? 'width:400px;height:60px' : 'height:300px;width:200px'};`}margin:100px;display:flex;flex-direction:${x ? 'row' : 'column'};direction:${c.rtl ? 'rtl' : 'ltr'}`,
      )
      ;[...ul.children].forEach(
        (li: any, i) => (li.style.cssText = `flex:none;${x ? 'width' : 'height'}:${c.sizes[i]}px`),
      )
      pointrix.sortable(ul, { axis: c.axis, animationDuration: 0 })
    }, spec)
    const a = await centre(page, 'B')
    const x = spec.axis === 'x'
    const forward = x && spec.rtl ? -1 : 1
    const edge = x ? (spec.rtl ? 105 : 495) : spec.page ? 690 : 395
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(x ? edge : a.x, x ? a.y : edge, { steps: 5 })
    await page.waitForTimeout(r.int(200, 500))
    const middle = spec.page && !x ? 350 : x ? 300 : 250
    await page.mouse.move(x ? middle : a.x, x ? a.y : middle, { steps: 3 })
    await page.waitForTimeout(50)
    const seen = (await centre(page, 'B'))[spec.axis]
    expect(Math.abs(seen - middle), 'follows').toBeLessThan(1.5)
    await page.mouse.up()
    await frame(page)
    const after = await page.evaluate(
      (axis) =>
        [...document.querySelectorAll('li')].map((el) => {
          const q = el.getBoundingClientRect()
          return [el.id, axis === 'x' ? q.x : q.y, axis === 'x' ? q.right : q.bottom] as const
        }),
      spec.axis,
    )
    const landed = after.find((q) => q[0] === 'B')!
    expect(Math.abs((landed[1] + landed[2]) / 2 - middle), JSON.stringify({ spec, after, forward })).toBeLessThan(61)
  })
}
