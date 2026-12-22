// The copy that follows the pointer in the top layer.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name.startsWith('mobile'), 'mouse and keyboard')
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => (window.log = []))
})

const log = (page: Page) => page.evaluate(() => window.log)
const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
async function press(page: Page, x: number, y: number, ...path: Array<[number, number]>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [px, py] of path) {
    await page.mouse.move(px, py, { steps: 6 })
    await frames(page)
  }
  await frames(page)
}

const seen = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      const copy = document.querySelector('.pointrix-overlay')!
      const r = copy.getBoundingClientRect()
      return {
        over: Math.abs(r.x + r.width / 2 - px) < 1 && Math.abs(r.y + r.height / 2 - py) < 1,
        size: [r.width, r.height].map(Math.round),
        top: copy.matches(':popover-open'),
      }
    },
    [x, y] as const,
  )

test('nothing clips it, and the element stays', async ({ page }) => {
  await page.evaluate(() => {
    const parent = box(0, 0, 'width:200px;height:200px;overflow:hidden')
    window.d = pointrix.draggable(box(20, 20, 'border:3px solid blue', parent), {
      overlay: pointrix.overlay(),
      dragClass: 'held',
    })
  })
  await press(page, 70, 70, [500, 400])
  expect(await seen(page, 500, 400)).toEqual({ over: true, size: [100, 100], top: true })
  // Pixels: it must be painted, not only be there.
  const shot = await page.screenshot({ clip: { x: 500, y: 400, width: 1, height: 1 } })
  const pixel = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement('canvas').getContext('2d')!
    c.drawImage(img, 0, 0)
    return [...c.getImageData(0, 0, 1, 1).data]
  }, shot.toString('base64'))
  expect(pixel[0]).toBeGreaterThan(180)
  expect(pixel[1]).toBeLessThan(80)
  const source = page.locator('.held')
  expect((await source.boundingBox())!.x).toBe(20)
  await page.mouse.up()
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
  await expect(source).toHaveCount(0)
  expect(await page.evaluate(() => window.d.getPosition())).toEqual({ x: 0, y: 0 })
})

for (const css of ['transform:scale(.5) rotate(30deg)', 'zoom:1.5', 'zoom:1.5;--old:1', 'transform:scaleX(-1)'])
  test(`it looks like the element inside ${css}`, async ({ page }) => {
    const at = await page.evaluate((style) => {
      // Older engines zoom without having this property.
      if (style.includes('--old')) delete (Element.prototype as any).currentCSSZoom
      const parent = box(200, 200, `width:200px;height:200px;${style}`)
      const el = box(20, 20, 'width:120px;transform:rotate(10deg)', parent)
      pointrix.draggable(el, { overlay: pointrix.overlay() })
      const r = el.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, size: [r.width, r.height].map(Math.round) }
    }, css)
    await press(page, at.x, at.y, [at.x + 90, at.y - 60])
    const got = await seen(page, at.x + 90, at.y - 60)
    expect(got.over).toBe(true)
    for (const i of [0, 1]) expect(Math.abs(got.size[i] - at.size[i])).toBeLessThanOrEqual(1)
  })

test('a zone goes by the copy, and takes it', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.dropzone(box(400, 0), { overlap: 'center', onDrop: () => window.log.push('drop') })
    pointrix.draggable(box(0, 0), { droppable: true, overlay: pointrix.overlay({ className: 'big tilt' }) })
  })
  await press(page, 10, 10, [410, 10])
  await expect(page.locator('.pointrix-overlay')).toHaveClass(/big tilt/)
  await page.mouse.up()
  expect(await log(page)).toEqual(['drop'])
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
})

test('your own element and your own drop animation', async ({ page }) => {
  await page.evaluate(() => {
    const element = () => {
      const el = document.createElement('div')
      el.textContent = '3 cards'
      return el
    }
    const drop = (copy: HTMLElement, landing: HTMLElement) => {
      window.log.push(copy.textContent, landing.className)
      return new Promise((r) => (window.finish = r))
    }
    pointrix.draggable(box(0, 0), {
      overlay: pointrix.overlay({ element, drop }),
      onDragSettle: () => window.log.push('settle'),
    })
  })
  await press(page, 50, 50, [300, 300])
  await expect(page.locator('.pointrix-overlay')).toHaveText('3 cards')
  await page.mouse.up()
  await expect.poll(() => log(page)).toEqual(['3 cards', 'box'])
  await expect(page.locator('.pointrix-overlay')).toHaveCount(1)
  await page.evaluate(() => window.finish())
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
  expect((await log(page)).at(-1)).toBe('settle')
})

test('destroying the instance takes the copy away', async ({ page }) => {
  await page.evaluate(() => (window.d = pointrix.draggable(box(0, 0), { overlay: pointrix.overlay() })))
  await press(page, 50, 50, [300, 300])
  await page.evaluate(() => window.d.destroy())
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
})

test('in a list the item shows its new place', async ({ page }) => {
  await page.evaluate(() => {
    const el = list('ABCD', 'width:200px;height:160px;overflow:hidden')
    pointrix.sortable(el, {
      overlay: pointrix.overlay(),
      onSortEnd: (e: any) => window.log.push(e.items.map((i: any) => i.id).join('')),
    })
  })
  await press(page, 50, 20, [300, 105])
  expect(await seen(page, 350, 105)).toEqual({ over: true, size: [200, 40], top: true })
  await page.waitForTimeout(250)
  expect((await page.locator('#A').boundingBox())!.y).toBe(80)
  await page.mouse.up()
  expect(await log(page)).toEqual(['BCAD'])
  await expect(page.locator('.pointrix-overlay')).toHaveCount(0)
  expect(
    await page.locator('li').evaluateAll((els) => els.map((e) => e.id + (e as HTMLElement).style.transform).join()),
  ).toBe('B,C,A,D')
})
