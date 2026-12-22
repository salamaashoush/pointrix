import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

async function centre(of: Locator) {
  const r = (await of.boundingBox())!
  return [r.x + r.width / 2, r.y + r.height / 2] as const
}
async function carry(page: Page, what: Locator, to: Locator) {
  await what.scrollIntoViewIfNeeded()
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

test('every shape goes in its hole, and only there', async ({ page }) => {
  await page.goto('')
  const piece = (n: string) => page.locator(`.piece.${n}`)
  const hole = (n: string) => page.locator(`.hole.${n}`)

  await carry(page, piece('circle'), hole('square'))
  await expect(piece('circle')).toBeVisible()
  await expect(hole('square')).not.toHaveClass(/full/)
  await expect.poll(() => piece('circle').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBe(0)
  await page.waitForTimeout(600)

  for (const n of ['circle', 'square', 'triangle', 'star', 'arch']) {
    await carry(page, piece(n), hole(n))
    await expect(hole(n)).toHaveClass(/full/)
    await expect(piece(n)).toBeHidden()
  }
  await page.getByRole('button', { name: 'Tip it out' }).click()
  await expect(page.locator('.piece:visible')).toHaveCount(5)
  await expect(page.locator('.hole.full')).toHaveCount(0)
})

test('a thrown shape falls into the hole it stops over', async ({ page }) => {
  await page.goto('')
  // Let go just before the hole, still moving, so that it slides in.
  const circle = page.locator('.piece.circle')
  const [x, y] = await centre(circle)
  const [tx, ty] = await centre(page.locator('.hole.circle'))
  const at = (share: number) => [x + (tx - x) * share, y + (ty - y) * share] as const
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(...at(i * 0.0225))
    await page.evaluate(() => new Promise(requestAnimationFrame))
  }
  await page.waitForTimeout(110)
  await page.mouse.up()
  await expect(page.locator('.hole.circle')).toHaveClass(/full/)
})

test('a shape can be put in with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('')
  const star = page.getByRole('button', { name: 'Black star' })
  const [x, y] = await centre(star)
  const [tx, ty] = await centre(page.locator('.hole.star'))
  await star.focus()
  await page.keyboard.press('Space')
  for (let i = 0; i < Math.round(Math.abs(tx - x) / 24); i++)
    await page.keyboard.press(tx > x ? 'ArrowRight' : 'ArrowLeft')
  for (let i = 0; i < Math.round(Math.abs(ty - y) / 24); i++)
    await page.keyboard.press(ty > y ? 'ArrowDown' : 'ArrowUp')
  await page.keyboard.press('Space')
  await expect(page.locator('.hole.star')).toHaveClass(/full/)
  await expect(page.locator('.piece:focus')).toHaveCount(1)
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
