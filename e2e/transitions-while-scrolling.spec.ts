// CSS transitions on the dragged element, which pages set for hover effects and the like.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
})

const left = (page: Page) => page.evaluate(() => document.querySelector('.box')!.getBoundingClientRect().left)

test('an element with a CSS transition stays under the pointer', async ({ page }) => {
  await page.evaluate(() => void pointrix.draggable(box(0, 0, 'transition: all 1s')))
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(60, 50)
  await page.mouse.move(250, 50)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  expect(await left(page)).toBeCloseTo(200, 0)
})

test('scrolling while a CSS transition would run does not throw the element off', async ({ page }) => {
  await page.evaluate(() => {
    document.body.style.height = '4000px'
    pointrix.draggable(box(0, 0, 'transition: all 1s'))
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(60, 50)
  await page.mouse.move(250, 50)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.evaluate(() => scrollBy(0, 40))
  await page.waitForTimeout(1500)
  expect(await left(page)).toBeCloseTo(200, 0)
})

test('momentum ignores the CSS transition too, and everything is put back', async ({ page }) => {
  await page.evaluate(() => {
    window.log = []
    const el = box(0, 0, 'transition: all 1s')
    pointrix.draggable(el, {
      momentum: true,
      onDragSettle: (p: any) => window.log.push(p.x - el.getBoundingClientRect().left, el.style.transition),
    })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(50 + i * 5, 50)
    await page.waitForTimeout(16)
  }
  await page.mouse.up()
  await page.waitForFunction(() => window.log.length > 0)
  const [gap, transition] = await page.evaluate(() => window.log)
  expect(Math.abs(gap)).toBeLessThan(1)
  expect(transition).toMatch(/^(all )?1s$/)
})

test('other transitions keep running, and destroying mid-drag puts them back', async ({ page }) => {
  await page.evaluate(() => {
    window.el = box(0, 0, 'transition: opacity 1s, transform 1s')
    window.d = pointrix.draggable(window.el)
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(150, 50)
  const opacity = await page.evaluate(() => {
    void getComputedStyle(window.el).opacity
    window.el.style.opacity = '0'
    return getComputedStyle(window.el).opacity
  })
  expect(Number(opacity)).toBeGreaterThan(0.5)
  expect(
    await page.evaluate(() => {
      window.d.destroy()
      return window.el.style.transition
    }),
  ).toBe('opacity 1s, transform 1s')
})

test('a sorted item with a CSS transition stays under the pointer', async ({ page }) => {
  await page.addStyleTag({ content: 'li { transition: all 1s }' })
  await page.evaluate(() => void pointrix.sortable(list('ABCDE')))
  await page.mouse.move(50, 20)
  await page.mouse.down()
  await page.mouse.move(50, 30)
  await page.mouse.move(50, 120)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const top = () => page.evaluate(() => document.getElementById('A')!.getBoundingClientRect().top)
  expect(await top()).toBeCloseTo(100, 0)
  await page.evaluate(() => scrollBy(0, 40))
  await page.waitForTimeout(1300)
  expect(await top()).toBeCloseTo(100, 0)
  await page.mouse.up()
})
