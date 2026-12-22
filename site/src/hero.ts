// The first screen: a small workspace of ordinary things, each with the part of the library that moves it.
// A cursor shows once what can be done, and is gone as soon as someone does something.
import {
  draggable,
  group,
  guides,
  lists,
  overlay,
  prefersReducedMotion,
  selectable,
  sortable,
  together,
  when,
} from 'pointrix'
import type { Draggable, Group, Sortable } from 'pointrix'
import { drawGuides } from './examples/lines'

const TASKS = ['Pack the tent', 'Charge the lamp', 'Buy matches', 'Fill the bottles']
const PHOTO = `<svg viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#8fc7ff" d="M0 0h240v180H0z"/><circle cx="184" cy="46" r="24" fill="#ffbe1a"/><path fill="#fff" d="M28 56a15 15 0 0 1 28-6 12 12 0 0 1 18 12H26z"/><path fill="#1f9d63" d="M0 122c44-34 84-32 124-10s78 18 116-4v72H0z"/><path fill="#0c5c3a" d="M0 150c60-22 130-14 240-8v38H0z"/><path fill="#ff4a1f" d="m92 136 36-52 36 52z"/><path fill="#c92c06" d="m128 84 36 52h-24z"/><path fill="#0c0c0f" d="m120 136 8-22 8 22z"/></svg>`

export function hero(root: HTMLElement): void {
  root.innerHTML = `
    <div class="thing photo" data-name="Photo of a tent">${PHOTO}</div>
    <div class="thing sticky">Call the campsite</div>
    <div class="thing sun" data-name="Sticker"></div>
    <div class="todo"><b>Before we go</b><ul aria-label="Before we go">${TASKS.map((t) => `<li>${t}</li>`).join('')}</ul></div>
    <div class="handles">${['n w', 'n e', 's e', 's w'].map((c) => `<span class="${c}" aria-label="Resize"></span>`).join('')}<span class="knob" aria-label="Turn"></span></div>
    <p class="says" aria-hidden="true"></p>
    <div id="lines" aria-hidden="true"></div>`
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const things = [...root.querySelectorAll<HTMLElement>('.thing')]
  const [photo, note] = things
  const says = $('.says')

  const selection = selectable(root, {
    items: '.thing',
    ignoreFrom: '.handles, .todo',
    // The page still scrolls by a finger that finds nothing.
    touchAction: 'pan-y',
    onSelect: () => frame.refresh(),
  })
  const drags = new Map<HTMLElement, Draggable>()
  const align = () =>
    when(
      (e) => !e.ctrlKey && !e.metaKey,
      guides({
        targets: () => [...things.filter((t) => t.isConnected && !selection.selected.includes(t)), $('.todo')],
        along: () => selection.selected,
        onChange: drawGuides($('#lines')),
      }),
    )

  const list: Sortable = sortable($('ul'), {
    group: 'hero',
    aria: false,
    overlay: overlay({ className: 'raised' }),
    onAdd({ item }) {
      // What came in is a copy of the note, and here it is one more line.
      const line = document.createElement('li')
      line.textContent = item.textContent
      item.replaceWith(line)
    },
  })
  for (const el of things) {
    const others = () => selection.selected.filter((o) => o !== el).map((o) => drags.get(o)!)
    drags.set(
      el,
      draggable(el, {
        aria: false,
        bounds: 'parent',
        modifiers: [align(), together(others)],
        into: el === note ? lists('hero') : undefined,
        onDragMove: () => frame.refresh(),
        onDragEnd() {
          frame.refresh()
          // It has become a line of the list.
          if (!$('ul').textContent!.includes('Call the campsite')) return
          selection.select([photo])
          note.remove()
          frame.refresh()
        },
      }),
    )
  }
  const frame: Group = group($('.handles'), {
    items: () => selection.selected.filter((el) => el.isConnected),
    drag: false,
    resize: {
      edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' },
      minWidth: 50,
      minHeight: 50,
      aspectRatio: (e) => e.shiftKey && 'preserve',
      fromPivot: (e) => e.altKey || 'across',
      modifiers: [align()],
    },
    rotate: { handle: '.knob', snap: (e) => (e.shiftKey ? 15 : undefined) },
  })
  // It lies a little askew, as pictures do.
  photo.style.transform = 'translate3d(0px, 0px, 0px) rotate(-6deg)'
  selection.select([photo])
  new ResizeObserver(() => frame.refresh()).observe(root)

  // Announcements would tell of what the cursor does, so they begin when that is over.
  const speak = () => {
    list.updateOptions({ aria: true })
    for (const [el, d] of drags) {
      d.updateOptions({ aria: true })
      if (el.dataset.name) el.ariaLabel = el.dataset.name
    }
  }
  if (prefersReducedMotion() || !matchMedia('(hover: hover)').matches) speak()
  else tour()

  function tour(): void {
    const cursor = document.createElement('div')
    cursor.className = 'cursor'
    cursor.ariaHidden = 'true'
    cursor.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 2.500 20 12l-7.200 1.600L9 20.500z" fill="#0c0c0f" stroke="#fff" stroke-width="1.600" stroke-linejoin="round"/></svg>`
    root.append(cursor)
    let over = false
    let held: { cancel(revert?: boolean): void } | undefined
    const at = { x: root.clientWidth * 0.5, y: root.clientHeight * 0.9 }
    const put = () => (cursor.style.transform = `translate(${at.x}px, ${at.y}px)`)
    put()

    const end = () => {
      if (over) return
      over = true
      held?.cancel(true)
      watching.disconnect()
      stop.abort()
      cursor.remove()
      says.textContent = ''
      says.classList.add('gone')
      speak()
      frame.refresh()
    }
    const stop = new AbortController()
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
      addEventListener(type, end, { signal: stop.signal, capture: true, passive: true })
    root.addEventListener('pointerenter', end, { signal: stop.signal })

    /** Go somewhere, evenly begun and ended, and tell how far each frame. */
    const go = (x: number, y: number, ms: number, step?: (dx: number, dy: number) => void) =>
      new Promise<void>((done) => {
        const from = { ...at }
        const began = performance.now()
        const tick = (now: number) => {
          if (over) return
          const t = Math.max(0, Math.min(1, (now - began) / ms))
          const share = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
          const next = { x: from.x + (x - from.x) * share, y: from.y + (y - from.y) * share }
          step?.(next.x - at.x, next.y - at.y)
          Object.assign(at, next)
          put()
          if (t < 1) requestAnimationFrame(tick)
          else done()
        }
        requestAnimationFrame(tick)
      })
    const wait = (ms: number) => new Promise<void>((done) => setTimeout(() => over || done(), ms))
    const spot = (el: HTMLElement, sx = 0.5, sy = 0.5) => {
      const [r, all] = [el.getBoundingClientRect(), root.getBoundingClientRect()]
      return [r.left - all.left + r.width * sx, r.top - all.top + r.height * sy] as const
    }
    const say = (text: string) => (says.textContent = text)

    const play = async () => {
      await wait(700)
      say('sortable(list)')
      const row = $('li:nth-child(1)')
      const [rx, ry] = spot(row, 0.62)
      await go(rx, ry, 800)
      if (list.grab(row)) {
        held = list
        cursor.classList.add('down')
        await go(rx + 6, ry + row.offsetHeight * 2.35, 900, (dx, dy) => list.moveBy(dx, dy))
        await wait(160)
        list.release()
        held = undefined
        cursor.classList.remove('down')
      }
      await wait(500)

      say('resizable(photo)')
      const [cx, cy] = spot($('.handles .s.e'))
      await go(cx, cy, 800)
      const { resize } = frame
      if (resize!.grab()) {
        held = resize!
        cursor.classList.add('down')
        await go(cx + 46, cy + 30, 800, (dx, dy) => resize!.moveBy(dx, dy))
        await wait(160)
        resize!.release()
        held = undefined
        cursor.classList.remove('down')
      }
      await wait(500)

      say('guides({ targets })')
      const drag = drags.get(note)!
      const [nx, ny] = spot(note)
      await go(nx, ny, 700)
      selection.select([note])
      if (drag.grab()) {
        held = drag
        cursor.classList.add('down')
        // Until its left side is under that of the list.
        const left = $('.todo').getBoundingClientRect().left - note.getBoundingClientRect().left
        await go(nx + left + 3, ny - 14, 1000, (dx, dy) => drag.moveBy(dx, dy))
        await wait(900)
        drag.release()
        held = undefined
        cursor.classList.remove('down')
      }
      await wait(500)
      selection.select([photo])
      end()
    }
    const watching = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      watching.disconnect()
      void play()
    })
    watching.observe(root)
  }
}
