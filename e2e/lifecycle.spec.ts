import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any
declare const fire: (target: EventTarget, type: string, id: number, x: number, y: number, o?: object) => PointerEvent

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/blank.html')
  await page.waitForFunction(() => window.ready)
  await page.evaluate(() => {
    window.log = []
    window.on = (name: string) => (e: any) => window.log.push(e?.cancelled ? `${name} cancelled` : name)
    window.fire = (target: EventTarget, type: string, pointerId: number, clientX: number, clientY: number, o = {}) => {
      const buttons = type === 'pointerup' ? 0 : 1
      const e = new PointerEvent(type, {
        pointerId,
        clientX,
        clientY,
        buttons,
        bubbles: true,
        cancelable: true,
        composed: true,
        ...o,
      })
      target.dispatchEvent(e)
      return e
    }
    window.frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
})
const log = (page: Page) => page.evaluate(() => window.log)

test('[01] cancel in onDragStart leaves no zone active', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = box(0, 0)
    const d = pointrix.draggable(el, {
      droppable: true,
      onDragStart: () => d.cancel(),
      onStart: window.on('start'),
      onEnd: window.on('end'),
    })
    pointrix.dropzone(box(200, 0), { onActivate: window.on('activate'), onDeactivate: window.on('deactivate') })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 50, 10)
    fire(document, 'pointerup', 1, 50, 10)
    return [pointrix.DropzoneManager.getActiveZones().length, ...window.log]
  })
  expect(r).toEqual([0])
})
test('[01] cancel in onDragMove: onMove does not follow onEnd', async ({ page }) => {
  await page.evaluate(async () => {
    const el = box(0, 0)
    const d = pointrix.draggable(el, {
      onDragMove: () => d.cancel(),
      onMove: window.on('move'),
      onEnd: window.on('end'),
    })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 50, 10)
    await window.frame()
    fire(document, 'pointerup', 1, 50, 10)
  })
  expect(await log(page)).toEqual(['end cancelled'])
})
test('[01] destroy in onDragEnd is the last callback', async ({ page }) => {
  await page.evaluate(async () => {
    const el = box(0, 0)
    const d = pointrix.draggable(el, {
      onDragEnd: () => d.destroy(),
      onDragSettle: window.on('settle'),
      onEnd: window.on('end'),
    })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 50, 10)
    fire(document, 'pointerup', 1, 50, 10)
  })
  expect(await log(page)).toEqual([])
})
test('[01] cancel in onDragMove with the keyboard, held by bounds', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluate(() => {
    const el = box(0, 0)
    const d = pointrix.draggable(el, {
      bounds: { left: 0, top: 0, right: 100, bottom: 100 },
      onDragMove: () => d.cancel(),
    })
    el.focus()
  })
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  expect(errors).toEqual([])
})
test('[01] destroy of a gesture by the drag it replaces', async ({ page }) => {
  const n = await page.evaluate(() => {
    const el = box(0, 0)
    pointrix.draggable(el, { threshold: 0, onDragEnd: (e: any) => e.cancelled && g.destroy() })
    const g = pointrix.gesturable(el)
    fire(el, 'pointerdown', 1, 10, 10)
    fire(el, 'pointerdown', 2, 50, 10)
    fire(document, 'pointerup', 1, 10, 10)
    fire(document, 'pointerup', 2, 50, 10)
    return pointrix.getActiveInteractionCount()
  })
  expect(n).toBe(0)
})
test('[02] a throw in the last move does not keep the drag alive', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = box(0, 0)
    window.addEventListener('error', (e: Event) => e.preventDefault())
    const d = pointrix.draggable(el, {
      threshold: 0,
      onDragMove: () => {
        throw new Error('x')
      },
      onDragEnd: window.on('end'),
    })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 50, 10)
    fire(document, 'pointerup', 1, 50, 10)
    return [d.interacting, pointrix.getActiveInteractionCount(), ...window.log]
  })
  expect(r).toEqual([false, 0, 'end'])
})
test('[02] a throw in one instance does not lose the frame of another', async ({ page }) => {
  const r = await page.evaluate(async () => {
    window.addEventListener('error', (e: Event) => e.preventDefault())
    const [a, b] = [box(0, 0), box(200, 0)]
    pointrix.draggable(a, {
      threshold: 0,
      onDragMove: () => {
        throw new Error('x')
      },
    })
    const d = pointrix.draggable(b, { threshold: 0 })
    fire(a, 'pointerdown', 1, 10, 10)
    fire(b, 'pointerdown', 2, 210, 10)
    fire(document, 'pointermove', 1, 50, 10)
    fire(document, 'pointermove', 2, 250, 10)
    await window.frame()
    fire(document, 'pointerup', 2, 250, 10)
    return d.getPosition().x
  })
  expect(r).toBe(40)
})
test('[02] a throw in onDrop leaves no zone active', async ({ page }) => {
  const r = await page.evaluate(() => {
    window.addEventListener('error', (e: Event) => e.preventDefault())
    const el = box(0, 0)
    pointrix.draggable(el, { droppable: true, threshold: 0, onDragEnd: window.on('end') })
    pointrix.dropzone(box(0, 0, 'pointer-events:none'), {
      onDrop: () => {
        throw new Error('x')
      },
    })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 50, 10)
    fire(document, 'pointerup', 1, 50, 10)
    return [pointrix.DropzoneManager.getActiveZones().length, ...window.log]
  })
  expect(r).toEqual([0, 'end'])
})
test('[03] lifting and replacing a finger starts from scale 1', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const el = box(0, 0, 'width:400px;height:400px')
    const seen: number[] = []
    pointrix.gesturable(el, {
      onGestureMove: (e: any) => seen.push(Math.round(e.scale * 100) / 100, Math.round(e.rotation)),
    })
    fire(el, 'pointerdown', 1, 100, 100)
    fire(el, 'pointerdown', 2, 200, 100)
    fire(document, 'pointermove', 2, 201, 100)
    await window.frame()
    fire(document, 'pointerup', 2, 201, 100)
    fire(el, 'pointerdown', 3, 100, 300)
    fire(document, 'pointermove', 3, 100, 301)
    await window.frame()
    fire(document, 'pointermove', 3, 100, 300)
    await window.frame()
    return seen
  })
  expect(r).toEqual([1, 0])
})
test('[04] a pinch the browser takes over ends as cancelled', async ({ page }) => {
  await page.evaluate(async () => {
    const el = box(0, 0, 'width:400px;height:400px')
    pointrix.gesturable(el, { onGestureEnd: window.on('end') })
    fire(el, 'pointerdown', 1, 100, 100)
    fire(el, 'pointerdown', 2, 200, 100)
    fire(document, 'pointermove', 2, 220, 100)
    await window.frame()
    fire(document, 'pointercancel', 1, 100, 100)
    fire(document, 'pointercancel', 2, 220, 100)
  })
  expect(await log(page)).toEqual(['end cancelled'])
})
test('[04] cancel ends a trackpad pinch', async ({ page }) => {
  await page.evaluate(async () => {
    const el = box(0, 0, 'width:400px;height:400px')
    const g = pointrix.gesturable(el, { trackpad: true, onGestureEnd: window.on('end') })
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 5, ctrlKey: true, bubbles: true, cancelable: true }))
    g.cancel()
    window.on('after')()
  })
  await page.waitForTimeout(200)
  expect(await log(page)).toEqual(['end cancelled', 'after'])
})
test('[05] onTap says where', async ({ page }) => {
  await page.evaluate(() => {
    const at = (name: string) => (e: any) => window.log.push([name, e.pointers[0]?.current])
    pointrix.pointrix(box(0, 0), { onTap: at('tap'), onDoubleTap: at('double') })
  })
  await page.mouse.click(30, 40)
  await page.mouse.click(30, 40)
  const at = { x: 30, y: 40 }
  expect(await log(page)).toEqual([
    ['tap', at],
    ['tap', at],
    ['double', at],
  ])
})
test('[06] a drag in a shadow root does not click its link', async ({ page }) => {
  await page.evaluate(() => {
    const root = box(0, 0, 'width:400px').attachShadow({ mode: 'open' })
    const a = document.createElement('a')
    a.href = '#went'
    a.style.cssText = 'display:block;width:100px;height:100px'
    a.textContent = 'x'
    root.append(a)
    pointrix.draggable(a)
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(150, 50, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => location.hash)).toBe('')
})
test('[07] a text field in a component inside stays usable', async ({ page }) => {
  const x = await page.evaluate(() => {
    const el = box(0, 0)
    const host = document.createElement('div')
    el.append(host)
    host.attachShadow({ mode: 'open' }).innerHTML = '<input style="width:80px" value="hello">'
    return (window.d = pointrix.draggable(el)) && 0
  })
  await page.mouse.move(20, 10)
  await page.mouse.down()
  await page.mouse.move(70, 10, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.d.getPosition().x)).toBe(x)
})
test('[08] letting go after Escape does not click', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    el.addEventListener('click', window.on('click'))
    pointrix.draggable(el)
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(150, 50, { steps: 5 })
  await page.evaluate(() => window.frame())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.mouse.move(60, 50)
  await page.mouse.up()
  expect(await log(page)).toEqual([])
  await page.mouse.click(50, 50)
  expect(await log(page)).toEqual(['click'])
})
test('[09] startFromEvent on a child does not take the pointer twice', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    const p = pointrix.pointrix(el, { onStart: window.on('start'), onEnd: window.on('end') })
    const grip = box(0, 0, 'width:20px;height:20px;background:blue', el)
    grip.addEventListener('pointerdown', (e) => p.startFromEvent(e))
  })
  await page.mouse.move(10, 10)
  await page.mouse.down()
  await page.mouse.up()
  expect(await log(page)).toEqual(['start', 'end'])
  expect(await page.evaluate(() => pointrix.getActiveInteractionCount())).toBe(0)
})
test('[09] startFromEvent does nothing when disabled or destroyed', async ({ page }) => {
  const r = await page.evaluate(() => {
    const el = box(0, 0)
    const d = pointrix.draggable(el, { onDragStart: window.on('start') })
    const e = new PointerEvent('pointerdown', { pointerId: 1, clientX: 5, clientY: 5, cancelable: true })
    d.enabled = false
    d.startFromEvent(e)
    d.cancel()
    d.enabled = true
    d.destroy()
    let error = ''
    try {
      d.startFromEvent(e)
    } catch (x) {
      error = String(x)
    }
    return [error, ...window.log]
  })
  expect(r).toEqual([''])
})
test('[09] startFromEvent of a sortable lifts the item under the event', async ({ page }) => {
  const r = await page.evaluate(() => {
    const ul = list('ABC')
    const s = pointrix.sortable(ul, { handle: '.none', onSortEnd: (e: any) => window.log.push(e.newIndex) })
    const outside = new PointerEvent('pointerdown', { pointerId: 1, clientX: 5, clientY: 5, cancelable: true })
    let error = ''
    try {
      s.startFromEvent(outside)
    } catch (x) {
      error = String(x)
    }
    const n = pointrix.getActiveInteractionCount()
    ul.children[0].addEventListener('pointerdown', (e: any) => s.startFromEvent(e))
    fire(ul.children[0], 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 10, 110)
    fire(document, 'pointerup', 1, 10, 110)
    return [error, n, ul.textContent]
  })
  expect(r).toEqual(['', 0, 'BCA'])
})
test('[10] destroy lets go of the signal', async ({ page }) => {
  const r = await page.evaluate(() => {
    const c = new AbortController()
    const el = box(0, 0)
    pointrix.draggable(el, { signal: c.signal }).destroy()
    pointrix.draggable(el)
    c.abort()
    return [el.style.cursor, el.getAttribute('aria-roledescription')]
  })
  expect(r).toEqual(['grab', 'draggable'])
})
test('[11] styles go with the last instance that needs them', async ({ page }) => {
  const r = await page.evaluate(() => {
    const ul = list('ABC')
    const s = pointrix.sortable(ul)
    const d = pointrix.draggable(ul)
    d.destroy()
    const after = ul.style.touchAction
    s.destroy()
    return [after, ul.style.touchAction, ul.style.userSelect]
  })
  expect(r).toEqual(['', '', ''])
})
test('[12] a second finger on a nested item moves neither it nor its parent', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const outer = box(0, 0, 'width:400px;height:400px')
    const inner = box(50, 50, '', outer)
    const [o, i] = [pointrix.draggable(outer), pointrix.draggable(inner)]
    fire(inner, 'pointerdown', 1, 60, 60)
    fire(document, 'pointermove', 1, 80, 60)
    fire(inner, 'pointerdown', 2, 90, 90)
    fire(document, 'pointermove', 2, 90, 190)
    await window.frame()
    return [o.getPosition().y, i.getPosition().x]
  })
  expect(r).toEqual([0, 20])
})
test('[12] pinching a nested item does not drag its parent', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const outer = box(0, 0, 'width:400px;height:400px')
    const inner = box(50, 50, '', outer)
    const o = pointrix.draggable(outer)
    pointrix.interactable(inner, { drag: true, gesture: true })
    fire(inner, 'pointerdown', 1, 60, 60)
    fire(inner, 'pointerdown', 2, 90, 90)
    fire(document, 'pointermove', 2, 90, 190)
    await window.frame()
    return o.getPosition().y
  })
  expect(r).toEqual(0)
})
test('[13] a pinch may replace a drag when one interaction is allowed', async ({ page }) => {
  await page.evaluate(async () => {
    pointrix.setMaxInteractions(1)
    const el = box(0, 0)
    pointrix.interactable(el, { drag: true, gesture: { onGestureStart: window.on('pinch') } })
    fire(el, 'pointerdown', 1, 10, 10)
    fire(document, 'pointermove', 1, 30, 10)
    fire(el, 'pointerdown', 2, 60, 60)
    fire(document, 'pointermove', 2, 90, 90)
    await window.frame()
  })
  expect(await log(page)).toEqual(['pinch'])
})
test('[14] three quick taps are one double tap', async ({ page }) => {
  await page.evaluate(() => {
    const el = box(0, 0)
    el.addEventListener('dblclick', window.on('native'))
    pointrix.pointrix(el, { onDoubleTap: window.on('double') })
  })
  await page.mouse.click(30, 40, { clickCount: 3 })
  expect((await log(page)).filter((x: string) => x === 'double')).toEqual(['double'])
})
test('[15] a release the page never saw ends the drag', async ({ page }) => {
  await page.evaluate(() => {
    pointrix.draggable(box(0, 0), { onDragStart: window.on('start'), onDragEnd: window.on('end') })
    // As a context menu, a dialog or a handler that stops the event does.
    window.addEventListener('pointerup', (e: Event) => e.stopImmediatePropagation(), { capture: true, once: true })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.up()
  await page.mouse.move(90, 50, { steps: 5 })
  await page.evaluate(() => window.frame())
  expect(await log(page)).toEqual([])
})
test('[15] a release while a dialog is open ends the drag', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'its driver cannot release the mouse then')
  page.on('dialog', async (d) => {
    await page.mouse.up()
    await d.accept()
  })
  await page.evaluate(() => {
    let asked = false
    window.d = pointrix.draggable(box(0, 0), {
      onDragMove: () => {
        if (asked) return
        asked = true
        alert('x')
      },
    })
  })
  await page.mouse.move(50, 50)
  await page.mouse.down()
  await page.mouse.move(90, 50, { steps: 5 })
  await page.waitForTimeout(200)
  await page.mouse.move(200, 50, { steps: 5 })
  await page.evaluate(() => window.frame())
  expect(await page.evaluate(() => window.d.interacting)).toBe(false)
  expect(await page.evaluate(() => window.d.getPosition().x)).toBeLessThanOrEqual(40)
})
test('[16] destroy stops auto-scroll', async ({ page }) => {
  await page.evaluate(() => {
    window.d = pointrix.draggable(box(0, 100), { modifiers: [pointrix.autoScroll()] })
  })
  const h = page.viewportSize()!.height
  await page.mouse.move(50, 150)
  await page.mouse.down()
  await page.mouse.move(60, h - 8, { steps: 5 })
  await page.waitForTimeout(150)
  const at = await page.evaluate(() => (window.d.destroy(), scrollY))
  await page.waitForTimeout(300)
  expect(at).toBeGreaterThan(0)
  expect(await page.evaluate(() => scrollY)).toBe(at)
})
test('[16] inline modifiers replaced during a drag stop with it', async ({ page }) => {
  await page.evaluate(() => {
    const d = pointrix.draggable(box(0, 100), {
      modifiers: [pointrix.autoScroll()],
      // As a framework does that renders on every move.
      onDragMove: () => d.updateOptions({ modifiers: [pointrix.autoScroll()] }),
    })
  })
  const h = page.viewportSize()!.height
  await page.mouse.move(50, 150)
  await page.mouse.down()
  await page.mouse.move(60, h - 8, { steps: 5 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  const at = await page.evaluate(() => scrollY)
  await page.waitForTimeout(300)
  expect(at).toBeGreaterThan(0)
  expect(await page.evaluate(() => scrollY)).toBe(at)
})
test('[16] modifiers added during a drag', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.evaluate(() => {
    const d = pointrix.draggable(box(0, 100), {
      onDragStart: () => d.updateOptions({ modifiers: [pointrix.autoScroll()] }),
    })
  })
  await page.mouse.move(50, 150)
  await page.mouse.down()
  await page.mouse.move(60, 170, { steps: 5 })
  await page.evaluate(() => window.frame())
  await page.mouse.up()
  expect(errors).toEqual([])
})
test.describe('touch', () => {
  test.skip(({ browserName }) => browserName !== 'chromium')
  test.use({ hasTouch: true })
  async function touch(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    return (type: string, ...points: Array<[number, number]>) =>
      cdp.send(
        'Input.dispatchTouchEvent' as any,
        { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) } as any,
      )
  }
  test('[11] a held list drags instead of scrolling when it also sorts', async ({ page }) => {
    await page.evaluate(() => {
      const ul = list('ABC', 'padding-top:100px;width:200px')
      pointrix.sortable(ul)
      window.d = pointrix.draggable(ul, { holdDelay: 200, touchAction: 'pan-y', onDragEnd: window.on('end') })
    })
    const send = await touch(page)
    await send('touchStart', [50, 90])
    await page.waitForTimeout(300)
    for (let y = 85; y >= 20; y -= 5) {
      await send('touchMove', [50, y])
      await page.waitForTimeout(16)
    }
    await send('touchEnd')
    expect(await page.evaluate(() => [window.log, scrollY, window.d.getPosition().y])).toEqual([['end'], 0, -70])
  })
  test('[00] removing the element during a touch ends the drag', async ({ page }) => {
    await page.evaluate(() => pointrix.draggable(box(0, 0), { onDragEnd: window.on('end') }))
    const send = await touch(page)
    await send('touchStart', [50, 50])
    for (let x = 55; x < 90; x += 5) await send('touchMove', [x, 50])
    await page.evaluate(() => document.querySelector('.box')!.remove())
    for (let x = 90; x < 120; x += 5) await send('touchMove', [x, 50])
    await send('touchEnd')
    await page.waitForTimeout(50)
    expect(await page.evaluate(() => [pointrix.getActiveInteractionCount(), window.log])).toEqual([0, ['end']])
  })
})
test('[17] the pointer takes over from a keyboard sort', async ({ page }) => {
  await page.evaluate(() => {
    window.ul = list('ABCD')
    pointrix.sortable(window.ul, { animationDuration: 0, onSortCancel: window.on('cancel') })
    window.ul.children[0].focus()
  })
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.mouse.move(20, 140)
  await page.mouse.down()
  await page.mouse.move(20, 145, { steps: 3 })
  await page.mouse.up()
  await page.waitForTimeout(100)
  const r = await page.evaluate(() => [
    window.ul.textContent,
    ...[...window.ul.children].map((el: any) => el.className + el.style.transform + el.style.zIndex),
  ])
  expect(['ABCD', 'BACD']).toContain(r[0])
  expect(r.slice(1)).toEqual(['', '', '', ''])
})
for (const [gone, want] of [
  [3, 'BCA'],
  [2, 'BDA'],
  [0, 'BCD'],
] as const) {
  test(`[18] item ${gone} removed while sorting`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const r = await page.evaluate((index) => {
      const ul = list('ABCD')
      pointrix.sortable(ul, { animationDuration: 0, onSortEnd: window.on('end'), onSortCancel: window.on('cancel') })
      const a = ul.children[0]
      fire(a, 'pointerdown', 1, 10, 10)
      fire(document, 'pointermove', 1, 10, 150)
      ul.children[index].remove()
      fire(document, 'pointerup', 1, 10, 150)
      return [ul.textContent, ...window.log]
    }, gone)
    expect(errors).toEqual([])
    expect(r).toEqual([want, gone ? 'end' : 'cancel'])
  })
}
test('[00] works in an iframe', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const f = document.createElement('iframe')
    f.style.cssText = 'position:absolute;left:100px;top:100px;width:500px;height:400px'
    document.body.append(f)
    const doc = f.contentDocument!
    doc.body.style.cssText = 'margin:0;height:100px'
    doc.body.innerHTML = '<a id=d href="#in" style="position:absolute;width:100px;height:100px;background:red">x</a>'
    window.d = pointrix.draggable(doc.getElementById('d'), { bounds: 'parent' })
  })
  await page.mouse.move(150, 150)
  await page.mouse.down()
  await page.mouse.move(250, 180, { steps: 5 })
  await page.mouse.move(50, 180, { steps: 5 })
  await page.mouse.move(250, 180, { steps: 5 })
  await page.mouse.up()
  expect(
    await page.evaluate(() => [window.d.getPosition(), document.querySelector('iframe')!.contentWindow!.location.hash]),
  ).toEqual([{ x: 100, y: 0 }, ''])
  void r
})
test('[18] the item removed on its way to another list', async ({ page }) => {
  await page.evaluate(() => {
    for (const [letters, left] of [
      ['ABC', 0],
      ['XYZ', 300],
    ] as const) {
      pointrix.sortable(list(letters, `position:absolute;top:0;left:${left}px;width:200px`), { group: 'g' })
    }
    document.getElementById('A')!.focus()
  })
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  const r = await page.evaluate(async () => {
    let error = ''
    try {
      document.getElementById('A')!.remove()
    } catch (e) {
      error = String(e)
    }
    await window.frame()
    return [error, ...[...document.querySelectorAll('ul')].map((ul) => ul.textContent)]
  })
  expect(r).toEqual(['', 'BC', 'XYZ'])
})
test('[18] the item removed between the press and the first move', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const n = await page.evaluate(async () => {
    const ul = list('ABC')
    pointrix.sortable(ul)
    const a = ul.children[0]
    fire(a, 'pointerdown', 1, 10, 10)
    a.remove()
    await Promise.resolve()
    fire(document, 'pointermove', 1, 10, 50)
    fire(document, 'pointermove', 1, 10, 90)
    await window.frame()
    const running = pointrix.getActiveInteractionCount()
    fire(document, 'pointerup', 1, 10, 90)
    return running
  })
  expect(errors).toEqual([])
  expect(n).toBe(0)
})
