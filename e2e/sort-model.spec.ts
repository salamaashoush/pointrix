// Random sorts checked against plain arrays. SEED and RUNS choose what to try.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const window: any

const FIRST = Number(process.env.SEED ?? 1)
const RUNS = Number(process.env.RUNS ?? 20)

function random(seed: number) {
  let a = seed * 0x9e3779b1
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  return { int, maybe: (p: number) => next() < p, pick: <T>(of: readonly T[]) => of[int(0, of.length - 1)] }
}

/** Runs in the page: builds the lists, keeps the arrays, and says what is wrong. */
function build(c: any) {
  document.body.replaceChildren()
  const w = (window.w = {
    c,
    lists: [] as any[],
    problems: [] as string[],
    events: [] as any[],
    model: [] as string[][],
  })
  const byId = (id: string) => document.getElementById(id)!
  const holder = (l: any) => l.el.querySelector('.wrap') ?? l.el
  const makeItem = (id: string, [iw, ih]: number[], hidden = false) => {
    const li = document.createElement('li')
    li.id = id
    li.className = 'item'
    li.innerHTML = c.handle ? '<b class="grip">::</b>' : ''
    li.style.cssText = `flex:none;background:#ccc;width:${iw}px;height:${ih}px;${hidden ? 'display:none;' : ''}${c.inline ?? ''}`
    li.dataset.style = li.style.cssText
    return li
  }
  const read = (l: any) => [...l.el.querySelectorAll('.item')].map((e: any) => e.id)
  const render = () => {
    w.lists.forEach((l, i) => {
      const want = w.model[i]
      if (read(l).join() !== want.join()) holder(l).append(...want.map((id) => byId(id)))
    })
  }
  const later = (f: () => void) => (c.render === 'sync' ? f() : c.render === 'microtask' ? queueMicrotask(f) : 0)
  c.lists.forEach((spec: any, i: number) => {
    const el = document.createElement('ul')
    el.id = `list${i}`
    const direction = c.axis === 'y' ? 'column' : 'row'
    const box = `display:flex;flex-direction:${direction};gap:${c.gap}px;${c.axis === 'xy' ? 'flex-wrap:wrap;align-content:flex-start;' : ''}`
    el.style.cssText = `position:absolute;left:${spec.left}px;top:${spec.top}px;width:${spec.width}px;height:${spec.height}px;overflow:${c.scrolls ? 'auto' : 'visible'};background:#eee;${c.rtl ? 'direction:rtl;' : ''}${c.wrap ? '' : box}`
    let inner = el
    if (c.wrap) {
      inner = document.createElement('div')
      inner.className = 'wrap'
      inner.style.cssText = `${box}min-height:10px`
      el.append(inner)
    }
    inner.append(...spec.items.map((it: any) => makeItem(it.id, it.size, it.hidden)))
    document.body.append(el)
    const l: any = { el }
    w.lists.push(l)
    w.model.push(spec.items.map((it: any) => it.id))
    const check = (e: any) => {
      if (e.oldIndex >= 0 && w.model[i][e.oldIndex] !== e.item.id)
        w.problems.push(`oldIndex ${e.oldIndex} is ${w.model[i][e.oldIndex]}, not ${e.item.id}`)
    }
    l.sortable = pointrix.sortable(el, {
      axis: c.axis,
      group: c.group,
      items: c.items || c.wrap ? '.item' : undefined,
      handle: c.handle ? '.grip' : undefined,
      animationDuration: 0,
      updateDOM: !c.render,
      autoScroll: false,
      id: (e: any) => e.id,
      onSort: (e: any) => {
        const want = [...w.model[i]]
        want.splice(e.newIndex, 0, ...want.splice(e.oldIndex, 1))
        check(e)
        if (e.order.join() !== want.join()) w.problems.push(`onSort order ${e.order} instead of ${want}`)
      },
      onSortEnd: (e: any) => {
        w.events.push(['end', i, e.item.id, e.oldIndex, e.newIndex])
        check(e)
        if (e.oldIndex >= 0) w.model[i].splice(e.newIndex, 0, ...w.model[i].splice(e.oldIndex, 1))
        if (e.order.join() !== w.model[i].join()) w.problems.push(`order ${e.order} instead of ${w.model[i]}`)
        if (e.items.map((x: any) => x.id).join() !== e.order.join()) w.problems.push('items differ from order')
        if (e.newId !== w.model[i][e.newIndex]) w.problems.push('newId')
        later(render)
      },
      onRemove: (e: any) => {
        w.events.push(['remove', i, e.item.id, e.oldIndex, e.newIndex])
        check(e)
        w.model[i].splice(e.oldIndex, 1)
      },
      onAdd: (e: any) => {
        w.events.push(['add', i, e.item.id, e.oldIndex, e.newIndex])
        w.model[i].splice(e.newIndex, 0, e.item.id)
      },
      onSortCancel: (e: any) => w.events.push(['cancel', i, e.id]),
    })
    if (spec.disabled) l.sortable.enabled = false
  })
  scrollTo(0, c.pageScroll)
  const place = (el: Element) => {
    const l = el.closest('ul')!
    const a = el.getBoundingClientRect()
    const b = l.getBoundingClientRect()
    return [a.x - b.x + l.scrollLeft, a.y - b.y + l.scrollTop, a.width, a.height].map((n) => Math.round(n * 10) / 10)
  }
  w.read = () => w.lists.map(read)
  w.places = () =>
    Object.fromEntries([...document.querySelectorAll('.item')].map((e) => [e.id, [e.closest('ul')!.id, ...place(e)]]))
  w.gap = () => {
    const p = document.querySelector('.sortable-placeholder')
    if (!p) return null
    const list = p.closest('ul')!
    return { list: list.id, index: [...list.querySelectorAll('.item, .sortable-placeholder')].indexOf(p) }
  }
  w.centre = (id: string) => {
    const r = byId(id).getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }
  w.add = (id: string, list: number, at: number, size: number[]) => {
    const l = w.lists[list]
    const items = l.el.querySelectorAll('.item')
    if (items[at]) items[at].before(makeItem(id, size))
    else holder(l).append(makeItem(id, size))
    w.model[list].splice(Math.min(at, items.length), 0, id)
  }
  w.remove = (id: string) => {
    byId(id).remove()
    w.model.forEach((m, i) => (w.model[i] = m.filter((x) => x !== id)))
  }
  w.clean = () => {
    const wrong: string[] = []
    if (document.querySelector('.sortable-placeholder')) wrong.push('placeholder left')
    w.lists.forEach((l, i) => {
      if (l.el.classList.length) wrong.push(`list${i} class ${l.el.className}`)
      const got = read(l)
      if (got.join() !== w.model[i].join()) wrong.push(`list${i} is ${got}, not ${w.model[i]}`)
      if (
        l.sortable
          .getOrder()
          .map((e: any) => e.id)
          .join() !== got.join()
      )
        wrong.push(`list${i} getOrder is stale`)
      l.el.querySelectorAll('.item').forEach((e: any, n: number) => {
        const probe = document.createElement('i')
        probe.style.cssText = e.dataset.style
        if (!c.handle) probe.style.cursor = 'grab'
        probe.style.touchAction = c.handle ? 'none' : 'manipulation'
        probe.style.userSelect = probe.style.webkitUserSelect = 'none'
        const props = new Set([...probe.style, ...e.style])
        for (const p of props)
          if (probe.style.getPropertyValue(p) !== e.style.getPropertyValue(p))
            wrong.push(`${e.id} ${p}: ${e.style.getPropertyValue(p)}`)
        if (e.className !== 'item') wrong.push(`${e.id} class ${e.className}`)
        if (e.getAttribute('aria-posinset') !== String(n + 1))
          wrong.push(`${e.id} posinset ${e.getAttribute('aria-posinset')} at ${n}`)
        if (e.getAttribute('aria-setsize') !== String(got.length)) wrong.push(`${e.id} setsize`)
        if (e.getAttribute('aria-grabbed') === 'true') wrong.push(`${e.id} grabbed`)
      })
    })
    return [...w.problems.splice(0), ...wrong]
  }
}

for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
  test(`random sorts ${seed}`, async ({ page }) => {
    test.setTimeout(30_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setViewportSize({ width: 1000, height: 700 })
    await page.goto('/e2e/blank.html')
    await page.waitForFunction(() => window.ready)

    const r = random(seed)
    const axis = r.pick(['x', 'y', 'xy'] as const)
    const mixed = axis !== 'xy' && r.maybe(0.6)
    const count = r.int(1, 3)
    const wrap = r.maybe(0.2)
    let ids = 0
    const size = () =>
      axis === 'x' ? [mixed ? r.int(20, 90) : 50, 40] : axis === 'y' ? [120, mixed ? r.int(20, 90) : 40] : [50, 50]
    const c: any = {
      axis,
      rtl: r.maybe(0.35),
      gap: r.pick([0, 7, 12]),
      group: count > 1 && r.maybe(0.85) ? 'g' : undefined,
      scrolls: r.maybe(0.4),
      handle: r.maybe(0.25),
      wrap,
      items: r.maybe(0.3),
      render: r.pick(['', '', 'sync', 'microtask']),
      inline: r.pick(['', '', 'z-index:2;', 'transform:rotate(180deg);', 'transform:translate(3px, 5px);']),
      pageScroll: r.pick([0, 0, 130]),
      lists: Array.from({ length: count }, (_, i) => ({
        left: axis === 'x' ? 40 : 40 + i * 300,
        top: axis === 'x' ? 150 + i * 160 : 150,
        width: axis === 'x' ? 520 : 200,
        height: axis === 'x' ? 80 : 380,
        disabled: i > 0 && r.maybe(0.15),
        items: Array.from({ length: i && r.maybe(0.25) ? 0 : r.int(1, 8) }, () => ({
          id: `i${ids++}`,
          size: size(),
          hidden: r.maybe(0.1),
        })),
      })),
    }
    await page.evaluate(build, c)
    const history: string[] = []

    for (let step = 0; step < 7; step++) {
      const l = r.int(0, count - 1)
      const visible: string[] = await page.evaluate((n) => {
        const b = window.w.lists[n].el.getBoundingClientRect()
        return [...window.w.lists[n].el.querySelectorAll('.item')]
          .filter((e: any) => {
            const q = e.getBoundingClientRect()
            return (
              q.width &&
              q.x + q.width / 2 > Math.max(b.x, 2) &&
              q.x + q.width / 2 < b.right &&
              q.y + 8 > b.y &&
              q.y + q.height / 2 < b.bottom &&
              q.bottom < 700
            )
          })
          .map((e: any) => e.id)
      }, l)
      if (!visible.length) continue
      const id = r.pick(visible)
      const before = await page.evaluate(() => window.w.model.map((m: string[]) => [...m]))
      const disabled = c.lists[l].disabled
      const keyboard = r.maybe(0.3)
      const action = r.pick(['', '', '', '', 'escape', 'add', 'remove', 'remove self', 'scroll', 'page', 'options'])
      let changed = false
      const interfere = async () => {
        history.push(action)
        if (action === 'add') {
          await page.evaluate(
            ([n, to, at, s]: any) => window.w.add(n, to, at, s),
            [`i${ids++}`, r.int(0, count - 1), r.int(0, 8), size()],
          )
          changed = true
        } else if (action === 'remove') {
          const others = before.flat().filter((x: string) => x !== id)
          if (others.length) await page.evaluate((n) => window.w.remove(n), r.pick(others) as string)
          changed = true
        } else if (action === 'remove self') await page.evaluate((n) => window.w.remove(n), id)
        else if (action === 'options')
          await page.evaluate(
            (d) => window.w.lists.forEach((q: any) => q.sortable.updateOptions({ dragClass: d, hoverClass: d })),
            `x${step}`,
          )
        else if (action === 'scroll')
          await page.evaluate((d) => window.w.lists.forEach((q: any) => q.el.scrollBy(d, d)), r.int(-60, 60))
        else if (action === 'page') await page.evaluate((d) => scrollBy(0, d), r.int(-60, 60))
        await page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))))
      }
      history.push(`${step}: ${keyboard ? 'keys' : 'pointer'} ${id} of ${JSON.stringify(before)}`)
      if (keyboard) {
        await page.focus('#' + id)
        await page.keyboard.press('Space')
        for (let k = r.int(1, 6); k; k--) {
          const key = r.pick(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'])
          history.push(key)
          await page.keyboard.press(key)
        }
      } else {
        // Keys that a disabled list leaves alone scroll the page, and Firefox takes its time over it.
        await page.evaluate(async () => {
          for (let still = 0, y = scrollY; still < 4; still = y === scrollY ? still + 1 : 0) {
            y = scrollY
            await new Promise(requestAnimationFrame)
          }
        })
        const at = await page.evaluate(
          ([n, h]: any) => {
            const q = (h ? document.querySelector(`#${n} .grip`)! : document.getElementById(n)!).getBoundingClientRect()
            return { x: q.x + q.width / 2, y: q.y + q.height / 2 }
          },
          [id, c.handle],
        )
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
        const spec = c.lists[r.int(0, count - 1)]
        for (let k = r.int(1, 3); k; k--) {
          const near = r.maybe(0.5)
          const x = near ? at.x + r.int(-120, 120) : spec.left + r.int(0, spec.width)
          const y = near ? at.y + r.int(-120, 120) : spec.top - c.pageScroll + r.int(0, spec.height)
          history.push(`to ${Math.round(x)},${Math.round(y)}`)
          await page.mouse.move(Math.max(1, x), Math.max(1, Math.min(695, y)), { steps: 4 })
        }
        await page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))))
      }
      if (action) await interfere()

      const lifted = await page.evaluate((n) => {
        const { places, gap, centre, lists } = window.w
        const el = document.getElementById(n)
        return {
          places: places(),
          gap: gap(),
          centre: el && centre(n),
          scroll: lists.map((q: any) => [q.el.scrollLeft, q.el.scrollTop]),
        }
      }, id)
      const cancelled = action === 'escape'
      if (cancelled) await page.keyboard.press('Escape')
      if (keyboard && !cancelled && action !== 'remove self') await page.keyboard.press('Space')
      if (!keyboard) await page.mouse.up()
      await page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))))

      const label = `${JSON.stringify(c, null, 0)}\n${history.join('\n')}\n`
      const after = await page.evaluate(() => ({
        wrong: window.w.clean(),
        read: window.w.read(),
        places: window.w.places(),
        events: window.w.events.splice(0),
      }))
      history.push(JSON.stringify(after.events))
      expect(errors, label).toEqual([])
      expect(after.wrong, label).toEqual([])
      if (disabled || cancelled || action === 'remove self') {
        if (action !== 'remove self' && !changed) expect(after.read, label).toEqual(before)
        continue
      }
      if (changed || !after.events.length) continue
      // What was on screen when it was let go is what stays.
      if (lifted.gap) {
        const to = Number(lifted.gap.list.slice(4))
        expect(after.read[to].indexOf(id), label + 'placeholder').toBe(lifted.gap.index)
      } else if (!c.scrolls) {
        for (const other in lifted.places)
          if (other !== id || keyboard) {
            const [list, ...p] = lifted.places[other]
            const [list2, ...q] = after.places[other]
            expect(list2, label + other).toBe(list)
            p.forEach((v: number, k: number) =>
              expect(Math.abs(v - q[k]), `${label}${other} ${p} became ${q}`).toBeLessThan(0.5),
            )
          }
      }
    }
  })
}
