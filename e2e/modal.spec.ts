// While a modal dialog is open, assistive technology sees nothing outside it.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<dialog><ul><li>one</li><li>two</li></ul></dialog>')
    pointrix.sortable('dialog ul')
    document.querySelector('dialog')!.showModal()
    document.querySelector<HTMLElement>('dialog li')!.focus()
  })
})

test('sorting in a modal dialog is announced inside it', async ({ page }) => {
  await page.keyboard.press('Space')
  await expect(page.locator('dialog [aria-live]')).toHaveText('Picked up one, position 1 of 2')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.locator('dialog [aria-live]')).toHaveText('Dropped one in position 2 of 2')
})

test('the accessibility tree has the instructions and the announcement', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP')
  await page.keyboard.press('Space')
  const cdp = await page.context().newCDPSession(page)
  const { nodes } = await cdp.send('Accessibility.getFullAXTree')
  const item = nodes.find((n) => n.role?.value === 'option')
  expect(item?.description?.value).toContain('Press Space or Enter to pick up')
  expect(nodes.some((n) => !n.ignored && n.name?.value === 'Picked up one, position 1 of 2')).toBe(true)
})
