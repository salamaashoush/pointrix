// Reactive options changed in place, as `options.axis = 'y'`.
import { expect, test } from '@playwright/test'

for (const name of ['svelte', 'vue']) {
  test(`${name} applies options that were mutated`, async ({ page }, info) => {
    test.skip(info.project.name.startsWith('mobile'), 'mouse')
    await page.goto(`/e2e/frameworks/mutated-${name}.html`)
    await page.click('#turn')
    for (const [id, x] of [
      ['#one', 0],
      ['#two', 300],
    ] as const) {
      await page.mouse.move(x + 50, 150)
      await page.mouse.down()
      await page.mouse.move(x + 90, 180, { steps: 4 })
      await page.mouse.up()
      expect(await page.locator(id).boundingBox()).toMatchObject({ x, y: 130 })
    }
  })
}
