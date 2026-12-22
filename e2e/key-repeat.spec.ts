import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

// Playwright sets `repeat` on every keydown after the first, as a held key does.
test('holding Space picks a draggable up once', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    const log = (name: string) => () => window.log.push(name)
    const el = box(0, 0)
    pointrix.draggable(el, { onDragStart: log('start'), onDragEnd: log('end') })
    el.focus()
  })
  for (let i = 0; i < 4; i++) await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  expect(await page.evaluate(() => window.log)).toEqual(['start'])
  for (let i = 0; i < 4; i++) await page.keyboard.down('Space')
  expect(await page.evaluate(() => [window.log, scrollY])).toEqual([['start', 'end'], 0])
})

test('holding Enter picks a sortable item up once', async ({ page }) => {
  await page.evaluate(() => {
    const ul = list('abc')
    pointrix.sortable(ul)
    ;(ul.children[0] as HTMLElement).focus()
  })
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('ul')).toHaveText('bac')
})
