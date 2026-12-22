// The same small app in every framework, driven with a real mouse and keyboard.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function drag(page: Page, selector: string, dx: number, dy: number) {
  const box = (await page.locator(selector).boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 6 })
  await page.mouse.up()
  return (await page.locator(selector).boundingBox())!
}

for (const name of ['react', 'vue', 'svelte', 'barq']) {
  test.describe(name, () => {
    test.beforeEach(async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.goto(`/e2e/frameworks/${name}.html`)
      await expect(page.locator('#state')).toHaveText('abcd 0')
      expect(errors).toEqual([])
    })

    test('drags, and follows a changed option without losing its place', async ({ page }) => {
      const first = await drag(page, '#box', 70, 60)
      expect(first).toMatchObject({ x: 290, y: 100 })
      await expect(page.locator('#state')).toHaveText('abcd 1')
      await page.click('#axis')
      const second = await drag(page, '#box', 50, 40)
      expect(second).toMatchObject({ x: 290, y: 140 })
      // The newest callback closure ran, not the first one.
      await expect(page.locator('#state')).toHaveText('abcd 2')
    })

    test('sorts through state, twice, with the framework owning the DOM', async ({ page }) => {
      await drag(page, '#a', 0, 85)
      await expect(page.locator('#state')).toHaveText('bcad 0')
      await expect(page.locator('#list li')).toHaveText(['b', 'c', 'a', 'd'])
      await page.waitForTimeout(250)
      await drag(page, '#d', 0, -130)
      await expect(page.locator('#state')).toHaveText('dbca 0')
      await expect(page.locator('#list li')).toHaveText(['d', 'b', 'c', 'a'])
    })

    test('sorts with the keyboard', async ({ page }) => {
      await page.focus('#b')
      await page.keyboard.press('Space')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Space')
      await expect(page.locator('#state')).toHaveText('acdb 0')
      await expect(page.locator('#list li')).toHaveText(['a', 'c', 'd', 'b'])
    })

    test('picks up items and elements that appear later', async ({ page }) => {
      await page.click('#add')
      await expect(page.locator('#list li')).toHaveCount(5)
      await drag(page, '#e', 0, -170)
      await expect(page.locator('#state')).toHaveText('eabcd 0')
      await page.click('#toggle')
      await expect(page.locator('#box')).toHaveCount(0)
      await page.click('#toggle')
      expect(await drag(page, '#box', 70, 0)).toMatchObject({ x: 290, y: 100 })
    })
  })
}
