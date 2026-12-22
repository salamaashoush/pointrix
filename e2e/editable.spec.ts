import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

test('an editable draggable can be typed in', async ({ page }) => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div id="note" class="box" contenteditable></div>')
    pointrix.draggable('#note')
    document.getElementById('note')!.focus()
  })
  await page.keyboard.type('a b')
  await expect(page.locator('#note')).toHaveText('a b')
})
