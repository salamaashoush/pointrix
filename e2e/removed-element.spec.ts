import { expect, test } from '@playwright/test'

test('a zone that Show removed stops taking part, and comes back with it', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse')
  await page.goto('/e2e/frameworks/removed.html')
  const drag = async () => {
    const box = (await page.locator('#box').boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + 40, box.y + 40, { steps: 3 })
    await page.mouse.up()
  }
  await page.click('#toggle')
  await expect(page.locator('#state')).toHaveText('none')
  await drag()
  await expect(page.locator('#state')).toHaveText('none')
  await page.click('#toggle')
  await expect(page.locator('#state')).toHaveText('none instance')
  await drag()
  await expect(page.locator('#state')).toHaveText('none instance activated')
})
