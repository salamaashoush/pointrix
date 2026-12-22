// Placing fields on a document. Positions are kept as shares of the page, so they fit it at any size.
import { autoScroll, draggable, dropzone, guides, overlay, resizable } from 'pointrix'
import type { Draggable, Resizable } from 'pointrix'
import { copyButton } from '../code'

type Kind = 'signature' | 'name' | 'date' | 'text' | 'check'
interface Field {
  el: HTMLElement
  kind: Kind
  who: string
  drag: Draggable
  size: Resizable
}
const KINDS: Record<Kind, { label: string; width: number; height: number }> = {
  signature: { label: 'Signature', width: 0.3, height: 0.055 },
  name: { label: 'Full name', width: 0.27, height: 0.032 },
  date: { label: 'Date', width: 0.18, height: 0.032 },
  text: { label: 'Text', width: 0.32, height: 0.032 },
  check: { label: 'Checkbox', width: 0.034, height: 0.024 },
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const pages = [...document.querySelectorAll<HTMLElement>('.sheet-page')]
const lines = $('#lines')
let all: Field[] = []
let chosen: Field | undefined
const who = () => $<HTMLInputElement>('[name=who]:checked').value

function choose(field?: Field): void {
  chosen?.el.classList.remove('selected')
  chosen = field
  field?.el.classList.add('selected')
}

const align = () =>
  guides({
    targets: () => all.filter((f) => f !== chosen).map((f) => f.el),
    onChange: (found) =>
      lines.replaceChildren(
        ...found.map(({ axis, at, from, to }) => {
          const line = document.createElement('i')
          line.style.cssText =
            axis === 'x'
              ? `left:${at}px;top:${from}px;height:${to - from}px;width:1px`
              : `top:${at}px;left:${from}px;width:${to - from}px;height:1px`
          return line
        }),
      ),
  })

/** Pixels become shares again, and what was moved with a transform gets a place of its own. */
function settle(field: Field, page = field.el.parentElement!): void {
  const r = field.el.getBoundingClientRect()
  const p = page.getBoundingClientRect()
  const [width, height] = [r.width / p.width, r.height / p.height]
  const inside = (at: number, length: number) => Math.max(0, Math.min(at, 1 - length))
  place(field, page, inside((r.x - p.x) / p.width, width), inside((r.y - p.y) / p.height, height), width, height)
}
function place({ el, drag }: Field, page: HTMLElement, x: number, y: number, width: number, height: number): void {
  if (el.parentElement !== page) page.append(el)
  drag.setPosition(0, 0)
  const percent = (n: number) => `${+(n * 100).toFixed(3)}%`
  Object.assign(el.style, { left: percent(x), top: percent(y), width: percent(width), height: percent(height) })
  tell()
}

function add(kind: Kind, page: HTMLElement, x: number, y: number, person = who()): Field {
  const { label, width, height } = KINDS[kind]
  const el = document.createElement('div')
  el.className = `field ${kind}`
  el.dataset.who = person
  el.ariaLabel = `${label}, ${person}`
  el.innerHTML = `<span class="name">${kind === 'check' ? '' : label}</span><span class="grip" aria-label="Resize"></span>`
  page.append(el)
  const field: Field = {
    el,
    kind,
    who: person,
    drag: draggable(el, {
      droppable: true,
      modifiers: [align(), autoScroll({ container: $('#paper') })],
      ignoreFrom: '.grip',
      onDragStart: () => choose(field),
      // Off the paper it goes back where it was.
      onDragEnd: ({ over, cancelled }) => {
        if (cancelled || !over) field.drag.setPosition(0, 0)
        else settle(field, over)
      },
    }),
    size: resizable(el, {
      edges: { right: '.grip', bottom: '.grip' },
      minWidth: 18,
      minHeight: 18,
      aspectRatio: kind === 'check' ? 'preserve' : undefined,
      modifiers: [align()],
      onResizeStart: () => choose(field),
      onResizeEnd: () => settle(field),
    }),
  }
  el.addEventListener('pointerdown', () => choose(field))
  el.addEventListener('focus', () => choose(field))
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return
    const next = all[all.indexOf(field) + 1] ?? all.at(-2)
    remove(field)
    next?.el.focus()
  })
  all.push(field)
  place(field, page, Math.max(0, Math.min(x, 1 - width)), Math.max(0, Math.min(y, 1 - height)), width, height)
  return field
}

function remove(field: Field): void {
  field.drag.destroy()
  field.size.destroy()
  field.el.remove()
  all = all.filter((f) => f !== field)
  if (chosen === field) chosen = undefined
  tell()
}

const share = (value: string) => Number((parseFloat(value) / 100).toFixed(4))
const data = () =>
  all.map(({ el, kind, who: person }) => ({
    kind,
    who: person,
    page: pages.indexOf(el.parentElement!) + 1,
    x: share(el.style.left),
    y: share(el.style.top),
    width: share(el.style.width),
    height: share(el.style.height),
  }))
function tell(): void {
  $('#data').textContent = JSON.stringify(data(), null, 1)
    .replace(/\n {2}/g, ' ')
    .replace(/\n \}/g, ' }')
  $('#count').textContent = `${all.length} ${all.length === 1 ? 'field' : 'fields'}`
}

for (const page of pages)
  dropzone(page, {
    overlap: 'center',
    hoverClass: 'over',
    accept: (el) => el.matches('.field, .tool'),
    onDrop: ({ data: kind, dragEvent, target }) => {
      if (!kind) return
      const { x, y } = dragEvent!.pointers[0].current
      const p = target.getBoundingClientRect()
      const { width, height } = KINDS[kind as Kind]
      choose(add(kind as Kind, target, (x - p.x) / p.width - width / 2, (y - p.y) / p.height - height / 2))
    },
  })

for (const tool of document.querySelectorAll<HTMLElement>('.tool')) {
  const kind = tool.dataset.kind as Kind
  draggable(tool, {
    droppable: true,
    data: kind,
    aria: false,
    modifiers: [autoScroll({ container: $('#paper') })],
    // The copy already has the size it will have on the page.
    overlay: overlay({
      element: () => {
        const el = document.createElement('div')
        const { clientWidth, clientHeight } = pages[0]
        el.className = `field ${kind}`
        el.dataset.who = who()
        el.innerHTML = `<span class="name">${kind === 'check' ? '' : KINDS[kind].label}</span>`
        el.style.width = `${KINDS[kind].width * clientWidth}px`
        el.style.height = `${KINDS[kind].height * clientHeight}px`
        return el
      },
      drop: null,
    }),
  })
  // Without a pointer: a press puts one on the page that shows, below the last.
  tool.addEventListener('click', () => {
    const last = all.at(-1)
    const page = last?.el.parentElement ?? pages[0]
    choose(add(kind, page, last ? share(last.el.style.left) : 0.1, last ? share(last.el.style.top) + 0.07 : 0.2))
    chosen!.el.focus()
  })
}

$('#preview').addEventListener('click', () => {
  const on = document.body.classList.toggle('filling')
  $('#preview').textContent = on ? 'Edit' : 'Fill in'
  for (const { el, kind, drag, size } of all) {
    drag.enabled = size.enabled = !on
    el.querySelector('input')?.remove()
    if (!on) continue
    const input = document.createElement('input')
    input.type = kind === 'check' ? 'checkbox' : kind === 'date' ? 'date' : 'text'
    input.setAttribute('aria-label', el.ariaLabel!)
    el.append(input)
  }
  choose()
})
$('#paper').addEventListener('pointerdown', (e) => (e.target as Element).closest('.field') || choose())
copyButton($('#copy'), () => JSON.stringify(data(), null, 2))

add('name', pages[0], 0.1, 0.235, 'Tenant')
add('date', pages[0], 0.6, 0.235, 'Tenant')
add('check', pages[0], 0.1, 0.62, 'Tenant')
add('signature', pages[1], 0.1, 0.34, 'Tenant')
add('signature', pages[1], 0.56, 0.34, 'Owner')
