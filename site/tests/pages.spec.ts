import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

const names = readdirSync(resolve(import.meta.dirname, '../../docs')).map((f) => f.replace('.md', ''))
const examples = ['', 'design/', 'form/', 'canvas/', 'webgl/', 'planner/'].map((e) => `examples/${e}`)
const pages = ['', ...names.map((n) => `docs/${n}/`), ...examples]

for (const path of pages)
  test(`${path || 'the front page'} loads, fits, and links to things that exist`, async ({ page, request }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('requestfailed', (r) => errors.push(r.url()))
    await page.goto(path)
    await expect(page.locator('h1')).toBeVisible()
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(over, `at ${width}`).toBeLessThanOrEqual(0)
    }
    // An empty place where a demo should be means its name is wrong.
    for (const demo of await page.locator('[data-demo]').all())
      expect(await demo.evaluate((el) => el.childElementCount)).toBeGreaterThan(0)

    const links = await page
      .locator('a[href]')
      .evaluateAll((all) => [...new Set(all.map((a) => (a as HTMLAnchorElement).href))])
    const own = links.filter((l) => new URL(l).origin === new URL(page.url()).origin)
    for (const url of new Set(own.map((l) => l.split('#')[0]))) {
      expect(url).toContain('/pointrix/')
      const response = await request.get(url)
      expect(response.status(), url).toBe(200)
      const body = await response.text()
      for (const link of own.filter((l) => l.startsWith(`${url}#`)))
        expect(body, link).toContain(`id="${decodeURIComponent(link.split('#')[1])}"`)
    }
    expect(errors).toEqual([])
  })
