// Several fingers over random zones, against a plain list of rects.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const window: any

const FIRST = Number(process.env.SEED ?? 1)
const RUNS = Number(process.env.RUNS ?? 20)

for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
  test(`random zones ${seed}`, async ({ page }) => {
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)
    const problems = await page.evaluate(async (first) => {
      let a = first * 0x9e3779b1
      const next = () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
      const maybe = (p: number) => next() < p
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const wrong: string[] = []
      const said: string[] = []
      const scroller = box(300, 20, 'width:320px;height:420px;overflow:auto;background:none')
      const tall = box(0, 0, 'width:300px;height:900px;background:none', scroller)
      const zones: any[] = []
      let ids = 0
      const addZone = () => {
        const parent =
          zones.length && maybe(0.3) ? zones[int(0, zones.length - 1)].el : maybe(0.4) ? tall : document.body
        const el = box(int(0, 250), int(0, 300), `width:${int(60, 220)}px;height:${int(60, 220)}px;opacity:.5`, parent)
        const accept = maybe(0.3) ? `.d${int(0, 2)}` : undefined
        const overlap = ([undefined, 'center', 0.25, 0.6] as const)[int(0, 3)]
        const z: any = { id: `z${ids++}`, el, accept, overlap, off: false, over: new Set(), on: new Set() }
        const say = (name: string) => (e: any) => said.push(`${name} ${z.id} ${e.draggable.id}`)
        z.zone = pointrix.dropzone(el, {
          accept,
          overlap,
          activeClass: 'on',
          hoverClass: 'over',
          onDrop: say('drop'),
          onDragEnter: say('enter'),
          onDragLeave: say('leave'),
          onActivate: say('activate'),
          onDeactivate: say('deactivate'),
        })
        zones.push(z)
      }
      for (let i = int(1, 5); i; i--) addZone()
      const drags = [0, 1, 2].map((i) => {
        const el = box(int(0, 200), i * 110, 'width:80px;height:80px')
        el.id = `d${i}`
        el.classList.add(`d${i}`)
        return { el, held: false, x: 0, y: 0, it: pointrix.draggable(el, { droppable: true, threshold: 0 }) }
      })
      const fire = (t: EventTarget, type: string, id: number, clientX: number, clientY: number) =>
        t.dispatchEvent(
          new PointerEvent(type, { clientX, clientY, pointerId: id + 10, buttons: 1, bubbles: true, cancelable: true }),
        )
      const hit = (z: any, d: any) => {
        const own = z.el.getBoundingClientRect()
        const clip = scroller.contains(z.el) ? scroller.getBoundingClientRect() : own
        const r = {
          left: Math.max(own.left, clip.left),
          top: Math.max(own.top, clip.top),
          right: Math.min(own.right, clip.right),
          bottom: Math.min(own.bottom, clip.bottom),
        }
        if (r.left >= r.right || r.top >= r.bottom) return false
        const q = d.el.getBoundingClientRect()
        const inside = (x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
        if (!z.overlap) return inside(d.x, d.y)
        if (z.overlap === 'center') return inside(q.x + q.width / 2, q.y + q.height / 2)
        const w = Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left))
        const h = Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top))
        return (w * h) / (q.width * q.height) >= z.overlap
      }
      // Of all it is over, only the last in the document has it, which is also the innermost.
      const winner = (d: any) =>
        zones
          .filter((z) => z.on.has(d) && !z.off && hit(z, d))
          .sort((p, q) => (p.el.compareDocumentPosition(q.el) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1))[0]
      const log: string[] = []
      const check = (what: string) => {
        log.push(what)
        for (const z of zones) {
          const on = [...z.on].length > 0
          const over = [...z.on].some((d: any) => winner(d) === z)
          const got = [z.zone.isActive, z.el.classList.contains('on'), z.zone.isOver, z.el.classList.contains('over')]
          if (got.join() !== [on, on, over, over].join())
            wrong.push(`${log.join('; ')}: ${z.id} ${got} not ${[on, on, over, over]}`)
        }
      }
      const move = (d: any) => {
        d.x = int(5, 700)
        d.y = int(5, 500)
        fire(document, 'pointermove', drags.indexOf(d), d.x, d.y)
      }
      for (let step = 0; step < 30 && !wrong.length; step++) {
        const d = drags[int(0, 2)]
        said.length = 0
        const kind = int(0, 9)
        if (!d.held) {
          const r = d.el.getBoundingClientRect()
          d.x = r.x + 10
          d.y = r.y + 10
          fire(d.el, 'pointerdown', drags.indexOf(d), d.x, d.y)
          d.held = true
          for (const z of zones) if (!z.off && (!z.accept || d.el.matches(z.accept))) z.on.add(d)
          move(d)
          await frame()
          check(`down ${d.el.id} ${d.x},${d.y}`)
        } else if (kind < 4) {
          move(d)
          await frame()
          check(`move ${d.el.id} ${d.x},${d.y}`)
        } else if (kind < 6) {
          const cancelled = maybe(0.3)
          if (maybe(0.5)) move(d)
          // Before the release nothing moves the element, so this is where it is dropped.
          await frame()
          const want = cancelled ? [] : [winner(d)].filter(Boolean).map((z) => `drop ${z.id} ${d.el.id}`)
          said.length = 0
          fire(document, cancelled ? 'pointercancel' : 'pointerup', drags.indexOf(d), d.x, d.y)
          d.held = false
          for (const z of zones) z.on.delete(d)
          const got = said.filter((s) => s.startsWith('drop'))
          log.push(`up ${d.el.id} ${cancelled}`)
          if (got.join() !== want.join()) wrong.push(`${log.join('; ')}: ${got} not ${want}`)
        } else if (kind === 6) {
          scroller.scrollTop += int(-150, 200)
          scrollBy(0, int(-60, 60))
          await frame()
          // A pointer that moves too: the page may scroll under one that does not carry its element.
          for (const q of drags) if (q.held) fire(document, 'pointermove', drags.indexOf(q), ++q.x, q.y)
          await frame()
          check('scroll')
        } else {
          if (kind === 7 && zones.length < 7) {
            addZone()
            const z = zones.at(-1)
            for (const q of drags) if (q.held && (!z.accept || q.el.matches(z.accept))) z.on.add(q)
            log.push(`add ${z.id}`)
          } else if (kind === 8 && zones.length > 1) {
            const z = zones.splice(int(0, zones.length - 1), 1)[0]
            z.zone.destroy()
            log.push(`destroy ${z.id}`)
            if (z.el.className !== 'box' || z.el.hasAttribute('aria-dropeffect')) wrong.push(`left ${z.el.outerHTML}`)
          } else {
            const z = zones[int(0, zones.length - 1)]
            if (z.off) continue
            z.zone.enabled = false
            z.off = true
            log.push(`disable ${z.id}`)
          }
          for (const q of drags) if (q.held) fire(document, 'pointermove', drags.indexOf(q), ++q.x, q.y)
          await frame()
          check('after')
        }
      }
      return wrong
    }, seed)
    expect(problems).toEqual([])
  })
}
