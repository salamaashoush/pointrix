import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const middle = async (of: Locator) => {
  const r = (await of.boundingBox())!
  return [r.x + r.width / 2, r.y + r.height / 2] as const
}
async function pull(page: Page, from: readonly [number, number], ...path: Array<readonly [number, number]>) {
  await page.mouse.move(...from)
  await page.mouse.down()
  for (const p of path) {
    await page.mouse.move(...p, { steps: 8 })
    await frames(page)
  }
  await page.mouse.up()
}

test.describe('design tool', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 800 })
    await page.goto('examples/design/')
  })
  const shape = (page: Page, i: number) => page.locator('.shape').nth(i)
  const field = (page: Page, name: string) => page.locator(`#fields [name=${name}]`)

  test('drags a new shape in, and undoes it', async ({ page }) => {
    await pull(page, await middle(page.locator('.strip').getByRole('button', { name: 'Ellipse' })), [1150, 600])
    await expect(page.locator('.shape')).toHaveCount(8)
    const [x, y] = await middle(shape(page, 7))
    expect(Math.hypot(x - 1150, y - 600)).toBeLessThan(2)
    await expect(page.locator('#layers li').first()).toHaveClass(/on/)
    await page.keyboard.press('Control+z')
    await expect(page.locator('.shape')).toHaveCount(7)
    await page.keyboard.press('Control+Shift+z')
    await expect(page.locator('.shape')).toHaveCount(8)
  })

  test('chooses several with a box, and moves them together', async ({ page }) => {
    const [a, b] = [shape(page, 5), shape(page, 6)]
    const [before, other] = [await middle(a), await middle(b)]
    const r = (await b.boundingBox())!
    await pull(page, [r.x + r.width + 40, r.y + r.height + 40], [r.x + 20, before[1]])
    await expect(page.locator('.shape.selected')).toHaveCount(2)
    await pull(page, other, [other[0] + 30, other[1] + 90])
    const [a2, b2] = [await middle(a), await middle(b)]
    expect(a2[0] - before[0]).toBeCloseTo(b2[0] - other[0], 0)
    expect(a2[1] - before[1]).toBeCloseTo(b2[1] - other[1], 0)
    expect(b2[1] - other[1]).toBeGreaterThan(80)
    // Together in the history too.
    await page.keyboard.press('Control+z')
    expect((await middle(a))[1]).toBeCloseTo(before[1], 0)
    expect((await middle(b))[1]).toBeCloseTo(other[1], 0)
  })

  test('what was moved turns around its own centre, and Alt resizes from there', async ({ page }) => {
    const box = shape(page, 6)
    await pull(page, await middle(box), [900, 520])
    const before = await middle(box)
    await pull(page, await middle(page.locator('.handles .knob')), [before[0] + 200, before[1]])
    await expect(field(page, 'angle')).toHaveValue('90')
    const turned = await middle(box)
    expect(Math.hypot(turned[0] - before[0], turned[1] - before[1])).toBeLessThan(1.5)
    await page.keyboard.down('Alt')
    const [x, y] = await middle(page.locator('.handles .s.e'))
    await pull(page, [x, y], [x - 30, y + 40])
    await page.keyboard.up('Alt')
    const grown = await middle(box)
    expect(Math.hypot(grown[0] - before[0], grown[1] - before[1])).toBeLessThan(1.5)
    expect(Number(await field(page, 'width').inputValue())).toBeGreaterThan(190)
  })

  test('Shift moves straight, Ctrl does not snap, and a round shape aligns by what is seen of it', async ({ page }) => {
    const ball = shape(page, 5)
    const rect = (await shape(page, 6).boundingBox())!
    const start = await middle(ball)
    const lines = page.locator('#lines .line')
    // Turned by 45 degrees, the corners of its box reach far out, but the ball does not.
    await ball.click()
    await field(page, 'angle').fill('45')
    await field(page, 'angle').press('Enter')
    const radius =
      (90 * (await ball.evaluate((el) => new DOMMatrix(getComputedStyle(el.parentElement!).transform).a))) / 2
    await page.mouse.move(...start)
    await page.mouse.down()
    // Its right side comes near the right side of the rectangle.
    await page.mouse.move(rect.x + rect.width - radius + 4, start[1] - 30, { steps: 8 })
    await frames(page)
    expect((await middle(ball))[0] + radius).toBeCloseTo(rect.x + rect.width, 0)
    await expect(lines.first()).toBeVisible()
    await page.keyboard.down('Control')
    await frames(page)
    expect((await middle(ball))[0] + radius).toBeCloseTo(rect.x + rect.width + 4, 0)
    await expect(lines).toHaveCount(0)
    await page.keyboard.up('Control')
    await page.keyboard.down('Shift')
    await frames(page)
    expect((await middle(ball))[1]).toBeCloseTo(start[1], 1)
    await page.mouse.up()
    await page.keyboard.up('Shift')
    // Begun with Shift, it is still chosen.
    await page.keyboard.down('Shift')
    await pull(page, await middle(ball), [start[0] + 10, start[1] + 90])
    await page.keyboard.up('Shift')
    await expect(ball).toHaveClass(/selected/)
    expect((await middle(ball))[1]).toBeGreaterThan(start[1] + 60)
  })

  test('a shape under another one can still be turned', async ({ page }) => {
    const ball = shape(page, 5)
    // Its knob comes to lie under the rectangle, which is above it.
    const [x, y] = await middle(shape(page, 6))
    await pull(page, await middle(ball), [x, y + 60])
    const before = await middle(ball)
    const rect = await middle(shape(page, 6))
    await pull(page, await middle(page.locator('.handles .knob')), [before[0] + 150, before[1]])
    await expect(field(page, 'angle')).toHaveValue('90')
    const after = await middle(ball)
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(1)
    expect(await middle(shape(page, 6))).toEqual(rect)
  })

  test('turns around a pivot that is put on a corner, and takes it back', async ({ page }) => {
    const box = shape(page, 6)
    await pull(page, await middle(box), [980, 420])
    const start = (await box.boundingBox())!
    await page.getByRole('button', { name: 'Pivot', exact: true }).click()
    const pivot = page.locator('.handles .pivot')
    await pull(page, await middle(pivot), [start.x, start.y])
    // Moving it leaves the shape alone.
    const same = (await box.boundingBox())!
    expect(Math.hypot(same.x - start.x, same.y - start.y)).toBeLessThan(1)
    const corner = await middle(pivot)
    expect(Math.hypot(corner[0] - start.x, corner[1] - start.y)).toBeLessThan(1)
    const knob = await middle(page.locator('.handles .knob'))
    await pull(page, knob, [corner[0] + 120, corner[1] + 60], [corner[0], corner[1] + 160])
    const now = await middle(pivot)
    expect(Math.hypot(now[0] - corner[0], now[1] - corner[1])).toBeLessThan(1)
    expect(Number(await field(page, 'angle').inputValue())).toBeGreaterThan(80)
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
    const back = (await box.boundingBox())!
    expect(Math.hypot(back.x - start.x, back.y - start.y)).toBeLessThan(1)
    await expect(page.locator('#pivot')).toHaveAttribute('aria-pressed', 'false')
  })

  test('resizes several at once, and undoes it', async ({ page }) => {
    const [a, b] = [shape(page, 5), shape(page, 6)]
    await a.click()
    await b.click({ modifiers: ['Shift'] })
    const [before, other] = [(await a.boundingBox())!, (await b.boundingBox())!]
    const [x, y] = await middle(page.locator('.handles .s.e'))
    await pull(page, [x, y], [x - 60, y + 100])
    const [now, then] = [(await a.boundingBox())!, (await b.boundingBox())!]
    expect(now.width).toBeLessThan(before.width - 20)
    expect(then.height).toBeGreaterThan(other.height + 20)
    expect(then.width / other.width).toBeCloseTo(now.width / before.width, 1)
    await page.keyboard.press('Control+z')
    expect((await a.boundingBox())!.width).toBeCloseTo(before.width, 0)
    expect((await b.boundingBox())!.height).toBeCloseTo(other.height, 0)
  })

  test('keeps proportions with the lock and with Shift', async ({ page }) => {
    const box = shape(page, 6)
    await pull(page, await middle(box), [900, 400])
    const size = async () => [
      Number(await field(page, 'width').inputValue()),
      Number(await field(page, 'height').inputValue()),
    ]
    const ratio = async () => {
      const [w, h] = await size()
      return w / h
    }
    const grow = async () => {
      const [x, y] = await middle(page.locator('.handles .s.e'))
      await pull(page, [x, y], [x + 60, y + 10])
    }
    await page.keyboard.down('Shift')
    await grow()
    await page.keyboard.up('Shift')
    expect((await size())[0]).toBeGreaterThan(180)
    expect(await ratio()).toBeCloseTo(150 / 90, 1)
    await page.getByRole('button', { name: 'Keep ratio' }).click()
    await grow()
    expect(await ratio()).toBeCloseTo(150 / 90, 1)
    await field(page, 'width').fill('300')
    await field(page, 'width').press('Enter')
    expect(await size()).toEqual([300, 180])
    await page.getByRole('button', { name: 'Keep ratio' }).click()
    await grow()
    expect(await ratio()).toBeGreaterThan(1.75)
  })

  test('turns with the knob, and resizes what is turned', async ({ page }) => {
    await expect(field(page, 'angle')).toHaveValue('-18')
    const [cx, cy] = await middle(shape(page, 2))
    await pull(page, await middle(page.locator('.handles .knob')), [cx + 60, cy - 60], [cx + 90, cy])
    await expect(field(page, 'angle')).toHaveValue('90')
    const width = Number(await field(page, 'width').inputValue())
    const corner = page.locator('.handles .s.e')
    const [x, y] = await middle(corner)
    await pull(page, [x, y], [x, y + 60])
    expect(Number(await field(page, 'width').inputValue())).toBeGreaterThan(width + 30)
  })

  test('zooms, and shapes still follow the pointer', async ({ page }) => {
    await page.mouse.move(700, 400)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, 60)
    await page.keyboard.up('Control')
    await expect(page.locator('#zoom')).not.toHaveText('115%')
    const ball = shape(page, 5)
    const [x, y] = await middle(ball)
    await pull(page, [x, y], [x + 70, y + 170])
    const [nx, ny] = await middle(ball)
    // Up to the range within which lines hold it.
    expect(Math.hypot(nx - x - 70, ny - y - 170)).toBeLessThan(9)
  })

  test('reorders layers, and what is drawn on top', async ({ page }) => {
    const rows = page.locator('#layers li')
    await pull(page, await middle(rows.last()), await middle(rows.first()))
    const [first, last] = await Promise.all([shape(page, 0), shape(page, 6)].map((s) => s.getAttribute('class')))
    expect([first, last].map((c) => c!.includes('oval'))).toEqual([true, false])
  })
})

test.describe('fields on a document', () => {
  const data = async (page: Page) => JSON.parse((await page.locator('#data').textContent())!)
  test.beforeEach(({ page }) => page.goto('examples/form/'))

  test('places a field where it is dropped, for whoever is chosen', async ({ page }) => {
    await page.getByRole('radio', { name: 'Owner' }).check({ force: true })
    const sheet = (await page.locator('.sheet-page').first().boundingBox())!
    await pull(page, await middle(page.locator('.panel').getByRole('button', { name: 'Date' })), [
      sheet.x + sheet.width * 0.75,
      sheet.y + sheet.height * 0.45,
    ])
    await expect(page.locator('.field')).toHaveCount(6)
    const made = (await data(page)).at(-1)
    expect(made).toMatchObject({ kind: 'date', who: 'Owner', page: 1 })
    expect(made.x + made.width / 2).toBeCloseTo(0.75, 1)
    expect(made.y + made.height / 2).toBeCloseTo(0.45, 1)
  })

  test('goes back when it is dropped beside the paper, and away with Delete', async ({ page }) => {
    const name = page.locator('.field.name').first()
    const [x, y] = await middle(name)
    await pull(page, [x, y], [300, y + 200])
    expect((await middle(name))[0]).toBeCloseTo(x, 0)
    await name.focus()
    await page.keyboard.press('Delete')
    await expect(page.locator('.field')).toHaveCount(4)
  })

  test('takes a field to the other page, scrolling on the way', async ({ page }) => {
    const name = page.locator('.field.name').first()
    await page.mouse.move(...(await middle(name)))
    await page.mouse.down()
    const paper = (await page.locator('#paper').boundingBox())!
    await page.mouse.move(paper.x + paper.width / 2, paper.y + paper.height - 12, { steps: 10 })
    await expect
      .poll(() => page.locator('#paper').evaluate((el) => el.scrollTop), { timeout: 8000 })
      .toBeGreaterThan(900)
    await page.mouse.move(paper.x + paper.width / 2, paper.y + paper.height / 2, { steps: 6 })
    await frames(page)
    await page.mouse.up()
    expect((await data(page)).find((f: { kind: string }) => f.kind === 'name').page).toBe(2)
  })

  test('can be filled in', async ({ page }) => {
    await page.getByRole('button', { name: 'Fill in' }).click()
    await page.getByRole('textbox', { name: 'Full name, Tenant' }).fill('Robin')
    await page.getByRole('checkbox', { name: 'Checkbox, Tenant' }).check()
    await expect(page.locator('.field input')).toHaveCount(5)
  })
})

test('nodes on the canvas move by pointer and by key', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 750 })
  await page.goto('examples/canvas/')
  const canvas = page.locator('canvas')
  const picture = async () => {
    await frames(page)
    return (await canvas.screenshot()).toString('base64')
  }
  const first = await picture()
  // The Echo, which nothing is connected to yet.
  await pull(page, [820, 495], [820, 620])
  await page.waitForTimeout(400)
  const moved = await picture()
  expect(moved).not.toBe(first)
  await page.locator('canvas button', { hasText: 'Mixer' }).focus()
  await page.keyboard.press('Shift+ArrowUp')
  expect(await picture()).not.toBe(moved)
})

test('blocks can be dragged in WebGL, and end in a square', async ({ page, browserName }) => {
  await page.goto('examples/webgl/')
  test.skip(await page.locator('.sorry').isVisible(), `no WebGL 2 in this ${browserName}`)
  const canvas = page.locator('canvas')
  const picture = async () => (await canvas.screenshot()).toString('base64')
  // Two pictures in a row that are the same: nothing moves any more.
  const rest = async () => {
    let last = ''
    await expect
      .poll(
        async () => {
          const was = last
          last = await picture()
          return was === last
        },
        { timeout: 10_000 },
      )
      .toBe(true)
    return last
  }
  const first = await rest()
  await page.locator('canvas button', { hasText: 'White' }).focus()
  await page.keyboard.press('ArrowRight')
  expect(await rest()).not.toBe(first)
  await page.keyboard.press('ArrowLeft')
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  expect((await rest()) === first).toBe(true)
})

test('events in the planner move, stretch, and are drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('examples/planner/')
  const event = page.getByRole('group', { name: 'Bread class' })
  const [x, y] = await middle(event)
  const column = (await page.locator('#week').boundingBox())!.width / 5
  await pull(page, [x, y], [x + column, y + 112])
  await expect(event).toHaveAccessibleName('Bread class 11:30 to 13:00, Thursday')
  // Another one is at that time already, so they stand beside each other.
  const [r, s] = await Promise.all(
    [event, page.getByRole('group', { name: 'Oven service' })].map(async (e) => (await e.boundingBox())!),
  )
  expect(Math.min(r.x + r.width, s.x + s.width)).toBeLessThanOrEqual(Math.max(r.x, s.x))
  await pull(page, [r.x + 40, r.y + r.height - 4], [r.x + 40, r.y + r.height + 52])
  await expect(event).toHaveAccessibleName('Bread class 11:30 to 14:00, Thursday')
  const week = (await page.locator('#week').boundingBox())!
  await pull(page, [week.x + column * 2.5, week.y + 30], [week.x + column * 2.5, week.y + 100])
  await expect(page.getByRole('group', { name: /Something new 8:30 to .*, Wednesday/ })).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('group', { name: /Something new/ })).toHaveCount(0)
})
