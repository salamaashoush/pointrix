import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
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
const lists = (page: Page) =>
  page.locator('ul').evaluateAll((els) => els.map((el) => [...el.children].map((c) => c.id).join('')))

test('items added mid-drag are known after a cancel', async ({ page }) => {
  await page.evaluate(() => (window.s = pointrix.sortable(list('ABC'))))
  await press(page, 20, 20, [20, 70])
  await page.evaluate(() => {
    const li = document.createElement('li')
    li.id = li.textContent = 'D'
    document.querySelector('ul')!.append(li)
  })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(
    await page.evaluate(() =>
      window.s
        .getOrder()
        .map((e: any) => e.id)
        .join(''),
    ),
  ).toBe('ABCD')
})

test('items added mid-drag count in the reported index', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    pointrix.sortable(list('ABC'), {
      id: (e: any) => e.id,
      onSortEnd: (e: any) => window.log.push([e.oldIndex, e.newIndex, e.order.join('')]),
    })
  })
  await press(page, 20, 20, [20, 70])
  await page.evaluate(() => {
    const li = document.createElement('li')
    li.id = li.textContent = 'D'
    document.querySelector('ul')!.append(li)
  })
  await page.mouse.up()
  expect(await lists(page)).toEqual(['BACD'])
  expect(await page.evaluate(() => window.log)).toEqual([[0, 1, 'BACD']])
})

for (const gone of ['A', 'B', 'C', 'D'] as const)
  test(`item ${gone} removed mid-drag of A below B`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.evaluate(() => pointrix.sortable(list('ABCD')))
    await press(page, 20, 20, [20, 70])
    await page.evaluate((g) => document.getElementById(g)!.remove(), gone)
    await page.mouse.up()
    await page.waitForTimeout(250)
    expect(errors).toEqual([])
    expect(await lists(page)).toEqual([{ A: 'BCD', B: 'ACD', C: 'BAD', D: 'BAC' }[gone]])
    expect(
      await page.locator('li').evaluateAll((e) => e.map((x: any) => x.style.zIndex + x.style.position).join('')),
    ).toBe('')
  })

for (const updateDOM of [true, false])
  test(`removing a keyboard-lifted item ends the sort, updateDOM ${updateDOM}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.evaluate((u) => {
      window.s = pointrix.sortable(list('ABC'), { updateDOM: u })
    }, updateDOM)
    await page.focus('#A')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    const threw = await page.evaluate(() => {
      try {
        document.getElementById('A')!.remove()
      } catch (e) {
        return String(e)
      }
      return ''
    })
    await frame(page)
    expect(threw).toBe('')
    expect(errors).toEqual([])
    expect(await lists(page)).toEqual(['BC'])
    expect(await page.evaluate(() => window.s.interacting)).toBe(false)
  })
