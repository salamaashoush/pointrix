import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

async function centre(of: Locator) {
  const r = (await of.boundingBox())!
  return [r.x + r.width / 2, r.y + r.height / 2] as const
}
async function carry(page: Page, what: Locator, to: Locator) {
  await what.scrollIntoViewIfNeeded()
  // Cards still move a little as they come into view.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const [x, y] = await centre(what)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 12, y, { steps: 3 })
  const [tx, ty] = await centre(to)
  await page.mouse.move(tx, ty, { steps: 12 })
  // Held still, so that it is a drop and not a throw.
  await page.waitForTimeout(350)
  await page.mouse.up()
}

/** Which of red, green and blue is strongest at a place on the screen, as what is drawn has no elements. */
async function hue(page: Page, x: number, y: number) {
  const shot = await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 4, height: 4 } })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const c = document.createElement('canvas').getContext('2d')!
    c.drawImage(image, 0, 0)
    const [r, g, b] = c.getImageData(1, 1, 1, 1).data
    return Math.max(r, g, b) - Math.min(r, g, b) < 40 ? 'none' : r > b ? 'red' : 'blue'
  }, shot.toString('base64'))
}
/** The blue ball at the top of the page, once it has arrived. */
async function ball(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('')
  const drawn = page.locator('.hero:is(.drawn, .no-webgl)')
  await expect(drawn).toBeAttached({ timeout: 15_000 })
  test.skip(/no-webgl/.test((await drawn.getAttribute('class')) ?? ''), 'no graphics card here')
  const { width, height } = (await page.locator('.hero canvas').boundingBox())!
  const wide = width > 900
  const from = [width * (wide ? 0.79 : 0.21), height * (wide ? 0.23 : 0.17)] as const
  await expect.poll(() => hue(page, ...from), { timeout: 15_000 }).toBe('blue')
  return { from, width, height }
}

test('an object at the top of the page can be dragged', async ({ page }) => {
  const { from, width, height } = await ball(page)
  const to = [width * 0.3, height * 0.45] as const
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: 8 })
  await page.waitForTimeout(350)
  await page.mouse.up()
  await expect(page.locator('.hero')).toHaveClass(/touched/)
  await expect.poll(() => hue(page, ...to), { timeout: 15_000 }).toBe('blue')
  await expect.poll(() => hue(page, ...from), { timeout: 15_000 }).not.toBe('blue')
})

test('an object at the top of the page can be moved with the keyboard', async ({ page }) => {
  const { from } = await ball(page)
  await page.locator('.hero canvas button', { hasText: 'Blue ball' }).focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await expect.poll(() => hue(page, from[0], from[1] + 160), { timeout: 15_000 }).toBe('blue')
})

test('a letter of the name can be pulled out, and goes back', async ({ page }) => {
  await page.goto('')
  const letter = page.locator('.letters span').nth(1)
  await letter.scrollIntoViewIfNeeded()
  const [x, y] = await centre(letter)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y - 60, { steps: 6 })
  await expect.poll(async () => Math.round((await centre(letter))[1] - y)).toBeLessThan(-40)
  await page.mouse.up()
  await expect.poll(async () => Math.round((await centre(letter))[1] - y)).toBe(0)
})

test('the list beside the code says what it would save', async ({ page }) => {
  await page.goto('')
  const list = page.locator('.tasks')
  await list.getByText('Pack the tent').focus()
  for (const key of ['Space', 'ArrowDown', 'Space']) await page.keyboard.press(key)
  await expect(page.locator('.beside output')).toHaveText("save(['lamp', 'tent', 'matches', 'bottles', 'map'])")
})

test('the options change the code and the movement', async ({ page }) => {
  await page.goto('')
  const demo = page.locator('[data-demo=drag]')
  await demo.getByRole('radio', { name: 'Grid' }).check({ force: true })
  await demo.getByRole('radio', { name: 'Across' }).check({ force: true })
  await demo.getByRole('checkbox', { name: 'Momentum' }).uncheck({ force: true })
  await expect(demo.locator('pre')).toHaveText(
    `import { draggable } from 'pointrix/drag'\nimport { snapGrid } from 'pointrix/modifiers'\n\ndraggable('#block', {\n  axis: 'x',\n  bounds: 'parent',\n  modifiers: [snapGrid({ x: 40, y: 40 })],\n})\n`,
    { useInnerText: false },
  )
  const cube = demo.locator('.cube')
  await cube.scrollIntoViewIfNeeded()
  const [x, y] = await centre(cube)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 93, y + 60, { steps: 6 })
  await page.mouse.up()
  const [nx, ny] = await centre(cube)
  expect([Math.round(nx - x), Math.round(ny - y)]).toEqual([80, 0])
})

test('cards move between lists, come in new, and go in the bin', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('')
  const board = page.locator('[data-demo=board]')
  const list = (i: number) => board.locator(`ul[data-list="${i}"]`)
  await carry(page, list(0).getByText('Water the plants'), list(1).getByText('Paint the fence'))
  await expect(list(1).locator('.card')).toHaveCount(2)
  await expect(board.locator('.count').first()).toHaveText('2')
  await carry(page, board.locator('.new'), list(2).getByText('Call the bike shop'))
  await expect(list(2).locator('.card')).toHaveCount(3)
  await expect(list(2)).toContainText('Something new')
  await expect(board.locator('.new')).toHaveCount(1)
  // Away from the edge of the screen, where a card that is held makes the page scroll.
  await board.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await carry(page, list(2).getByText('Return the ladder'), board.locator('.bin'))
  await expect(list(2).locator('.card')).toHaveCount(2)
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
})

test('the picture can be put together', async ({ page }) => {
  await page.goto('')
  const tiles = page.locator('[data-demo=puzzle] li')
  for (let i = 0; i < 9; i++) {
    const order = await tiles.evaluateAll((all) => all.map((t) => Number((t as HTMLElement).dataset.n)))
    if (order[i] === i) continue
    await carry(page, tiles.nth(order.indexOf(i)), tiles.nth(i))
    await page.waitForTimeout(260)
  }
  await expect(page.locator('[data-demo=puzzle] [role=status]')).toHaveText('There it is, in 5 swaps.')
})

test('the kite resizes from a handle, by hand and by key', async ({ page }) => {
  await page.goto('')
  const demo = page.locator('[data-demo=resize]')
  const sheet = demo.locator('.sheet')
  const width = () => sheet.evaluate((el: HTMLElement) => el.offsetWidth)
  const before = await width()
  await demo.locator('.grip.right:not(.top, .bottom)').focus()
  await page.keyboard.press('Shift+ArrowRight')
  expect(await width()).toBe(before + 50)
  await expect(demo.locator('output')).toContainText(String(before + 50))
})

test('the kite turns around a pivot that can be moved, and resizes from it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('')
  const demo = page.locator('[data-demo=resize]')
  const says = demo.locator('output')
  await expect(says).toHaveText('-18°, 170 × 190, pivot 50% 50%')
  await carry(page, demo.locator('.pivot'), demo.locator('.grip.bottom.left'))
  await expect(says).toHaveText('-18°, 170 × 190, pivot 0% 100%')
  const pivot = await centre(demo.locator('.pivot'))
  await carry(page, demo.locator('.turner'), demo.locator('.grip.right:not(.top, .bottom)'))
  await expect(says).not.toContainText('-18°')
  await demo.getByRole('radio', { name: 'The pivot' }).check({ force: true })
  await demo.locator('.grip.top.right').focus()
  await page.keyboard.press('ArrowRight')
  await expect(says).toContainText('180 × 190')
  const now = await centre(demo.locator('.pivot'))
  expect(Math.hypot(now[0] - pivot[0], now[1] - pivot[1])).toBeLessThan(1.5)
  await demo.locator('.pivot').dblclick()
  await expect(says).toContainText('pivot 50% 50%')
})

test('the record grows with Ctrl and the wheel', async ({ page }) => {
  await page.goto('')
  const record = page.locator('[data-demo=gesture] .record')
  await record.scrollIntoViewIfNeeded()
  await record.evaluate((el) => {
    for (let i = 0; i < 5; i++)
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: -6, ctrlKey: true, bubbles: true, cancelable: true }))
  })
  await expect(page.locator('[data-demo=gesture] output')).toHaveText('1.35×, 0°')
})

test('rows swipe sideways and sort up and down', async ({ page }) => {
  await page.goto('docs/draggable/')
  const demo = page.locator('[data-demo=swipe]')
  const row = demo.getByText('Bread')
  await row.scrollIntoViewIfNeeded()
  let [x, y] = await centre(row)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 130, y + 3, { steps: 8 })
  await page.mouse.up()
  await expect(row).toHaveClass(/done/)
  await page.waitForTimeout(260)
  ;[x, y] = await centre(row)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 2, y + 75, { steps: 8 })
  await page.mouse.up()
  await expect(demo.locator('.row')).toHaveText(['Milk', 'Apples', 'Bread', 'Coffee'])
})

test('tabs and search work from the keyboard', async ({ page }) => {
  await page.goto('')
  await page.getByRole('tab', { name: 'No framework' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tabpanel')).toContainText('pointrix/react')
  await page.goto('docs/getting-started/')
  await page.keyboard.press('/')
  await page.getByRole('searchbox').fill('swap')
  await expect(page.locator('.search a').first()).toContainText('Grids and swapping')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/docs\/sortable\/#grids-and-swapping$/)
})

test.describe('building blocks', () => {
  test.beforeEach(({ page }) => page.setViewportSize({ width: 1280, height: 900 }))

  test('the bead goes along the line, and the marble around the walls', async ({ page }) => {
    await page.goto('docs/recipes/')
    const bead = page.locator('.bead')
    await expect(bead).toHaveAttribute('aria-valuenow', '20')
    await bead.scrollIntoViewIfNeeded()
    const [x, y] = await centre(bead)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 600, y, { steps: 20 })
    await page.mouse.up()
    await expect(bead).toHaveAttribute('aria-valuenow', '100')

    const maze = page.locator('.maze')
    await maze.scrollIntoViewIfNeeded()
    const r = (await maze.boundingBox())!
    await page.mouse.move(...(await centre(maze.locator('.marble'))))
    await page.mouse.down()
    for (const [sx, sy] of [
      [0.7, 0.1],
      [0.7, 0.38],
      [0.3, 0.38],
      [0.3, 0.62],
      [0.8, 0.62],
      [0.9, 0.93],
    ]) {
      await page.mouse.move(r.x + r.width * sx, r.y + r.height * sy, { steps: 10 })
      // Movement within one frame would count as a straight line through a wall.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    }
    await expect(maze).toHaveClass(/won/)
    await page.mouse.up()
  })

  test('the sheet, the dial and the panes work with keys', async ({ page }) => {
    await page.goto('docs/recipes/')
    const top = () => page.locator('.drawer').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42)
    expect(await top()).toBe(150)
    await page.locator('.drawer').focus()
    for (const key of ['Space', 'ArrowUp', 'Space']) await page.keyboard.press(key)
    await expect.poll(top).toBe(0)
    const dial = page.locator('.dial-face')
    await dial.focus()
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
    await expect(dial).toHaveAttribute('aria-valuenow', '10')
    await page.locator('.divider').focus()
    await page.keyboard.press('Shift+ArrowRight')
    expect(await page.locator('.pane').evaluate((el: HTMLElement) => el.offsetWidth)).toBe(250)
  })

  test('ten thousand rows sort, and pictures come in', async ({ page }) => {
    await page.goto('docs/virtual/')
    const song = (i: number) => page.locator(`.song[data-index="${i}"]:not(.pointrix-overlay)`)
    await page.locator('.window-of-rows').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await carry(page, song(1), song(4))
    await expect(page.locator('.window-of-rows + output')).toHaveText('From 2 to 5')
    await expect(song(4)).toHaveText('Song 2')
    await page.goto('docs/native/')
    const picker = page.waitForEvent('filechooser')
    await page.locator('.basket').click()
    await (await picker).setFiles(['site/public/og.png'])
    await expect(page.locator('.basket img')).toHaveCount(1)
    await expect(page.locator('.basket b')).toHaveText('1 here')
  })

  test('the frame turns what is chosen', async ({ page }) => {
    await page.goto('docs/group/')
    const demo = page.locator('[data-demo=group]')
    await demo.locator('.turner').focus()
    await page.keyboard.press('Shift+ArrowRight')
    const angle = (i: number) =>
      demo
        .locator('.tile')
        .nth(i)
        .evaluate((el: HTMLElement) => /rotate\((\S+)deg/.exec(el.style.transform)?.[1])
    expect(await angle(1)).toBe('45')
    expect(await angle(0)).toBeUndefined()
  })
})
