// Which of several drop zones gets a drag.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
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

const zone = `(name, left, top, css, parent, options = {}) => {
  const el = box(left, top, css, parent)
  el.id = name
  const say = (what) => (e) => log.push(what + ' ' + name)
  pointrix.dropzone(el, { onDragEnter: say('enter'), onDragLeave: say('leave'), onDrop: say('drop'), ...options })
  return el
}`
const setup = (page: Page, code: string) => page.evaluate(`{ const zone = ${zone}; ${code} }`)

test('the inner of nested zones wins, and hands over to the outer', async ({ page }) => {
  await setup(
    page,
    `const outer = zone('outer', 200, 0, 'width:300px;height:300px')
     zone('inner', 100, 100, '', outer)
     pointrix.draggable(box(0, 0), { droppable: true })`,
  )
  await press(page, 50, 50, [220, 50], [350, 150])
  await page.mouse.move(220, 150, { steps: 4 })
  await frames(page)
  await page.mouse.move(350, 150, { steps: 4 })
  await page.mouse.up()
  expect(await log(page)).toEqual([
    'enter outer',
    'leave outer',
    'enter inner',
    'leave inner',
    'enter outer',
    'leave outer',
    'enter inner',
    'drop inner',
    'leave inner',
  ])
})

test('of overlapping zones the later wins, unless another has a higher priority', async ({ page }) => {
  await setup(
    page,
    `zone('a', 200, 0, 'width:200px'); zone('b', 300, 0, 'width:200px')
     zone('c', 200, 200, 'width:200px', document.body, { priority: 1 }); zone('d', 300, 200, 'width:200px')
     pointrix.draggable(box(0, 0), { droppable: true })`,
  )
  await press(page, 50, 50, [250, 50], [350, 50])
  await page.mouse.move(350, 250, { steps: 4 })
  await page.mouse.up()
  expect((await log(page)).filter((l: string) => !l.startsWith('leave'))).toEqual([
    'enter a',
    'enter b',
    'enter c',
    'drop c',
  ])
})

test('the part of a zone that a scroller hides is not there', async ({ page }) => {
  await setup(
    page,
    `const scroller = box(200, 0, 'width:200px;height:100px;overflow:auto')
     zone('z', 0, 80, 'width:180px;height:200px', scroller)
     pointrix.draggable(box(0, 0), { droppable: true })`,
  )
  await press(page, 50, 50, [50, 150], [300, 150])
  expect(await log(page)).toEqual([])
  await page.mouse.move(300, 90, { steps: 4 })
  await page.mouse.up()
  expect(await log(page)).toEqual(['enter z', 'drop z', 'leave z'])
})

test('closestCenter picks the nearest zone without touching it', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.closestCenter }
     zone('near', 300, 0, '', document.body, o); zone('far', 600, 0, '', document.body, o)
     pointrix.draggable(box(0, 0), { droppable: true })`,
  )
  await press(page, 50, 50, [150, 50])
  await page.mouse.up()
  expect(await log(page)).toContain('drop near')
  expect(await log(page)).not.toContain('drop far')
})

test('a zone sees the data, and can turn the drag away', async ({ page }) => {
  await setup(
    page,
    `const outer = zone('outer', 200, 0, 'width:300px;height:300px')
     zone('picky', 100, 0, '', outer, { onDragEnter: (e) => { log.push(e.data.type); e.reject() } })
     zone('never', 0, 300, '', document.body, { accept: (el, data) => data.type === 'other' })
     pointrix.draggable(box(0, 0), { droppable: true, data: { type: 'card' }, onDragEnd: (e) => log.push(e.over?.id) })`,
  )
  await press(page, 50, 50, [350, 50])
  await page.mouse.move(352, 52, { steps: 2 })
  await page.mouse.up()
  const got = await log(page)
  expect(got).toContain('card')
  expect(got).toContain('drop outer')
  expect(got).not.toContain('drop picky')
  expect(got.at(-1)).toBe('outer')
})

test('a zone in an iframe can be dropped on', async ({ page }) => {
  await page.evaluate(async () => {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:absolute;left:300px;top:100px;width:300px;height:300px;border:5px solid'
    frame.srcdoc = '<body style="margin:0"><div id="z" style="margin:100px 0 0 100px;width:100px;height:100px"></div>'
    document.body.append(frame)
    await new Promise((r) => frame.addEventListener('load', r))
    pointrix.dropzone(frame.contentDocument!.getElementById('z'), { onDrop: () => window.log.push('drop') })
    pointrix.draggable(box(0, 0), { droppable: true })
  })
  await press(page, 50, 50, [380, 180])
  await page.mouse.up()
  expect(await log(page)).toEqual([])
  const { x, y } = await page.locator('.box').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x + 50, y: r.y + 50 }
  })
  await press(page, x, y, [455, 255])
  await page.mouse.up()
  expect(await log(page)).toEqual(['drop'])
})

test('a screen reader hears which zone it is', async ({ page }) => {
  await page.evaluate(() => {
    const z = box(100, 0)
    z.setAttribute('aria-label', 'Bin')
    pointrix.dropzone(z)
    pointrix.draggable(box(0, 0), { droppable: true, keyboard: { step: 30 } })
  })
  const said = page.locator('[aria-live]')
  await page.locator('.box').nth(1).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(said).toHaveText('Over Bin')
  await page.keyboard.press('Space')
  await expect(said).toHaveText('Dropped on Bin')
})

/** The zone that is entered last, or that takes the drop. */
const chosen = async (page: Page) => (await log(page)).filter((l: string) => !l.startsWith('leave')).at(-1)

test('pointerDistance goes by the pointer, and not by where the element is', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.pointerDistance }
     zone('a', 300, 300, '', document.body, o); zone('b', 700, 300, '', document.body, o)
     pointrix.draggable(box(0, 0, 'width:600px'), { droppable: true })`,
  )
  // Held at its right end, so its centre is nearer to a and the pointer to b.
  await press(page, 580, 50, [640, 60])
  expect(await chosen(page)).toBe('enter b')
  await page.mouse.up()
  expect(await chosen(page)).toBe('drop b')
})

test('pointerFirst takes what is under the pointer, then what is touched, then nothing', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.pointerFirst }
     const outer = zone('outer', 300, 0, 'width:300px;height:300px', document.body, o)
     zone('inner', 180, 100, '', outer, o)
     zone('large', 300, 320, 'width:400px;height:200px', document.body, o)
     pointrix.draggable(box(0, 0, 'width:200px;height:200px'), { droppable: true })`,
  )
  await press(page, 20, 20, [60, 20])
  expect(await log(page)).toEqual([])
  // Its right side reaches into the outer one, though the pointer does not.
  await page.mouse.move(150, 20, { steps: 4 })
  await frames(page)
  expect(await chosen(page)).toBe('enter outer')
  await page.mouse.move(530, 150, { steps: 4 })
  await frames(page)
  expect(await chosen(page)).toBe('enter inner')
  // Touches the large one with most of it, but the pointer is in the outer one.
  await page.mouse.move(320, 290, { steps: 4 })
  await frames(page)
  expect(await chosen(page)).toBe('enter outer')
  await page.mouse.move(320, 340, { steps: 4 })
  await page.mouse.up()
  expect(await chosen(page)).toBe('drop large')
})

test('directionBiased picks what is ahead, also while resting and when let go of', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.directionBiased }
     zone('left', 150, 0, '', document.body, o); zone('right', 500, 0, '', document.body, o)
     zone('low', 300, 500, '', document.body, o)
     pointrix.draggable(box(300, 0), { droppable: true })`,
  )
  // The left one is nearer all the time.
  await press(page, 350, 50, [370, 50])
  expect(await chosen(page)).toBe('enter right')
  // A tremor is no change.
  await page.mouse.move(368, 50)
  await frames(page)
  expect(await chosen(page)).toBe('enter right')
  await page.mouse.move(350, 50, { steps: 4 })
  await frames(page)
  expect(await chosen(page)).toBe('enter left')
  await page.mouse.move(350, 160, { steps: 4 })
  await frames(page)
  expect(await chosen(page)).toBe('enter low')
  await page.mouse.up()
  expect(await chosen(page)).toBe('drop low')
})

for (const rule of ['closestCenter', 'closestCorners', 'pointerDistance', 'directionBiased'])
  test(`${rule} never picks a zone that is not displayed`, async ({ page }) => {
    await setup(
      page,
      `const o = { overlap: pointrix.${rule} }
       zone('hidden', 0, 0, 'display:none', document.body, o); zone('seen', 700, 0, '', document.body, o)
       pointrix.draggable(box(0, 0), { droppable: true })`,
    )
    await press(page, 50, 50, [80, 50])
    await page.mouse.up()
    expect(await chosen(page)).toBe('drop seen')
  })

test('a flick that comes as a single move has a direction', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.directionBiased }
     zone('left', 150, 0, '', document.body, o); zone('right', 500, 0, '', document.body, o)
     pointrix.draggable(box(300, 0), { droppable: true })`,
  )
  await page.mouse.move(350, 50)
  await page.mouse.down()
  await page.mouse.move(370, 50)
  await page.mouse.up()
  expect(await chosen(page)).toBe('drop right')
})

test('a flick of a list item has a direction too', async ({ page }) => {
  await setup(
    page,
    `const o = { overlap: pointrix.directionBiased }
     zone('left', 150, 0, '', document.body, o); zone('right', 500, 0, '', document.body, o)
     pointrix.sortable(list('ab', 'position:absolute;left:300px;top:0;width:100px'), { droppable: true, threshold: 0, holdDelay: 0 })`,
  )
  await page.mouse.move(350, 20)
  await page.mouse.down()
  await page.mouse.move(372, 20)
  await page.mouse.up()
  expect((await log(page)).filter((l: string) => l.startsWith('enter'))).toEqual(['enter right'])
})
