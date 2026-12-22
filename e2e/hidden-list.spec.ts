import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse and keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('the keyboard does not move an item into a hidden list', async ({ page }) => {
  await page.evaluate(() => {
    const css = 'position:absolute;top:0;width:100px;'
    const lists = [list('ab', `${css}left:200px`), list('c', `${css}display:none`), list('d', `${css}left:20px`)]
    for (const ul of lists) pointrix.sortable(ul, { group: 'g' })
    document.getElementById('a')!.focus()
  })
  for (const key of ['Space', 'ArrowLeft', 'ArrowLeft', 'Space']) await page.keyboard.press(key)
  await expect(page.locator('#a')).toBeVisible()
  expect(await page.locator('ul').evaluateAll((all) => all.map((ul) => ul.textContent))).toEqual(['b', 'c', 'ad'])
})
