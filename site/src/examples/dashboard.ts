// A dashboard whose widgets move and grow on a grid, and push the others out of the way.
import { draggable, dropzone, overlay, prefersReducedMotion, resizable } from 'pointrix'
import type { Draggable, Resizable } from 'pointrix'

interface Cell {
  id: number
  kind: keyof typeof KINDS
  /** In columns and rows. */
  x: number
  y: number
  w: number
  h: number
}
interface Live {
  el: HTMLElement
  drag: Draggable
  size: Resizable
}

const bars = [38, 62, 48, 80, 55, 92, 70]
const KINDS = {
  visitors: {
    title: 'Visitors',
    w: 3,
    h: 2,
    html: `<p class="figure">8,214</p><p class="more">12% more than last week</p>`,
  },
  sales: {
    title: 'Sales by day',
    w: 6,
    h: 3,
    html: `<svg viewBox="0 0 280 100" preserveAspectRatio="none" aria-hidden="true">${bars.map((v, i) => `<rect x="${i * 40 + 6}" y="${100 - v}" width="28" height="${v}" rx="5" fill="var(--${i === 5 ? 'red' : 'sky'})"/>`).join('')}</svg>`,
  },
  trend: {
    title: 'Trend',
    w: 6,
    h: 3,
    html: `<svg viewBox="0 0 280 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 78C40 70 52 30 92 42s58 34 96 8 58-34 92-38v88H0z" fill="var(--cobalt)" opacity=".16"/><path d="M0 78C40 70 52 30 92 42s58 34 96 8 58-34 92-38" fill="none" stroke="var(--cobalt)" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`,
  },
  orders: {
    title: 'New orders',
    w: 3,
    h: 3,
    html: `<ul><li>Rye loaf<b>12</b></li><li>Plum cake<b>7</b></li><li>Rolls<b>40</b></li><li>Seed bread<b>9</b></li></ul>`,
  },
  goal: {
    title: 'Goal',
    w: 3,
    h: 2,
    html: `<p class="figure">72%</p><div class="meter"><i style="width:72%"></i></div>`,
  },
  note: {
    title: 'Note',
    w: 3,
    h: 2,
    html: `<p class="plain">Order flour before Friday. The mill is closed next week.</p>`,
  },
} as const

const GAP = 14
const ROW = 74
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const board = $('#tiles')
const ghost = $('#landing')

let cells: Cell[] = []
let ids = 1
const live = new Map<number, Live>()

const columns = () => (board.clientWidth < 640 ? 6 : 12)
const step = () => (board.clientWidth + GAP) / columns()
const rect = ({ x, y, w, h }: Cell) => ({
  left: x * step(),
  top: y * (ROW + GAP),
  width: w * step() - GAP,
  height: h * (ROW + GAP) - GAP,
})
const hit = (a: Cell, b: Cell) =>
  a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Put one where it is wanted, move the others down out of its way, and let all of them rise again. */
function settle(all: Cell[], first?: Cell): Cell[] {
  const wide = columns()
  const fit = (c: Cell): Cell => {
    const w = Math.min(c.w, wide)
    return { ...c, w, x: Math.max(0, Math.min(c.x, wide - w)), y: Math.max(0, c.y) }
  }
  const order = (list: Cell[]) => list.sort((a, b) => a.y - b.y || a.x - b.x)
  const placed: Cell[] = first ? [fit(first)] : []
  for (const cell of order(all.filter((c) => c.id !== first?.id).map(fit))) {
    while (placed.some((p) => hit(p, cell))) cell.y++
    placed.push(cell)
  }
  const done: Cell[] = []
  for (const cell of order(placed)) {
    while (cell.y > 0 && !done.some((p) => hit(p, { ...cell, y: cell.y - 1 }))) cell.y--
    done.push(cell)
  }
  return done
}

/** @param held stays under the pointer, and the ghost shows where it will be */
function show(list: Cell[], held?: number): void {
  for (const cell of list) {
    const { left, top, width, height } = rect(cell)
    const style = { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }
    if (cell.id === held) Object.assign(ghost.style, style)
    else Object.assign(live.get(cell.id)!.el.style, style)
  }
  ghost.hidden = held === undefined
  const rows = Math.max(0, ...list.map((c) => c.y + c.h))
  board.style.height = `${rows * (ROW + GAP) + 90}px`
}

/** The new layout is there. Glide the one that was held from where it was let go. */
function drop(cell: Cell): void {
  const { el, drag } = live.get(cell.id)!
  const from = el.getBoundingClientRect()
  drag.setPosition(0, 0)
  el.classList.add('still')
  show(cells)
  const to = el.getBoundingClientRect()
  requestAnimationFrame(() => el.classList.remove('still'))
  if (prefersReducedMotion()) return
  el.animate(
    [{ translate: `${from.x - to.x}px ${from.y - to.y}px`, width: `${from.width}px`, height: `${from.height}px` }, {}],
    {
      duration: 220,
      easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
    },
  )
}

function add(cell: Cell): void {
  const { title, html } = KINDS[cell.kind]
  const el = document.createElement('div')
  el.className = `widget ${cell.kind}`
  el.ariaLabel = title
  el.innerHTML = `<header><h2>${title}</h2><button type="button" aria-label="Remove ${title}">×</button></header><div class="body">${html}</div><span class="corner" aria-label="Size of ${title}"></span>`
  board.append(el)
  const own = () => cells.find((c) => c.id === cell.id)!
  let before: Cell[] = []
  let wanted: Cell | undefined
  const begin = () => {
    before = cells
    wanted = undefined
    el.classList.add('held')
    show(cells, cell.id)
  }
  const want = (next: Partial<Cell>) => {
    const from = before.find((c) => c.id === cell.id)!
    const now = { ...from, ...next }
    if (wanted && (['x', 'y', 'w', 'h'] as const).every((k) => wanted![k] === now[k])) return
    wanted = now
    cells = settle(before, now)
    show(cells, cell.id)
  }
  const end = (cancelled: boolean) => {
    if (cancelled) cells = before
    el.classList.remove('held')
    drop(own())
    if (!cancelled) say()
  }
  live.set(cell.id, {
    el,
    drag: draggable(el, {
      ignoreFrom: 'button, .corner',
      // With the keyboard, one press is one place.
      keyboard: { step: Math.round(step()) },
      onDragStart: begin,
      onDragMove({ x, y }) {
        const { left, top } = rect(before.find((c) => c.id === cell.id)!)
        want({ x: Math.round((left + x) / step()), y: Math.max(0, Math.round((top + y) / (ROW + GAP))) })
      },
      onDragEnd: (e) => end(e.cancelled),
    }),
    size: resizable(el, {
      edges: { right: '.corner', bottom: '.corner' },
      keyboard: { step: Math.round(step()) },
      minWidth: 120,
      minHeight: ROW,
      onResizeStart: begin,
      onResizeMove({ width, height }) {
        const { x } = before.find((c) => c.id === cell.id)!
        want({
          w: Math.max(2, Math.min(columns() - x, Math.round((width + GAP) / step()))),
          h: Math.max(1, Math.round((height + GAP) / (ROW + GAP))),
        })
      },
      onResizeEnd: (e) => end(e.cancelled),
    }),
  })
  el.querySelector('button')!.addEventListener('click', () => {
    const it = live.get(cell.id)!
    it.drag.destroy()
    it.size.destroy()
    el.remove()
    live.delete(cell.id)
    cells = settle(cells.filter((c) => c.id !== cell.id))
    show(cells)
    say()
  })
}

function say(): void {
  $('#layout').textContent = JSON.stringify(
    cells.map(({ kind, x, y, w, h }) => ({ kind, x, y, w, h })),
    null,
    1,
  ).replace(/\n {2}/g, ' ')
}

// New widgets come from the panel, by a drag or a press.
function create(kind: Cell['kind'], x: number, y: number): void {
  const { w, h } = KINDS[kind]
  const cell: Cell = { id: ids++, kind, x, y, w, h }
  add(cell)
  cells = settle([...cells, cell], cell)
  live.get(cell.id)!.el.classList.add('still')
  show(cells)
  requestAnimationFrame(() => live.get(cell.id)?.el.classList.remove('still'))
  say()
}
for (const kind of Object.keys(KINDS) as Array<Cell['kind']>) {
  const tool = document.createElement('button')
  tool.type = 'button'
  tool.className = 'tool'
  tool.textContent = KINDS[kind].title
  $('#kinds').append(tool)
  draggable(tool, { droppable: true, data: kind, overlay: overlay(), aria: false })
  tool.addEventListener('click', () => create(kind, 0, Math.max(0, ...cells.map((c) => c.y + c.h))))
}
dropzone($('.sheet-of-widgets'), {
  hoverClass: 'over',
  accept: '.tool',
  onDrop({ data, dragEvent }) {
    const kind = data as Cell['kind']
    const { x, y } = dragEvent!.pointers[0].current
    const r = board.getBoundingClientRect()
    const width = KINDS[kind].w * step()
    create(kind, Math.round((x - r.x - width / 2) / step()), Math.max(0, Math.round((y - r.y - 30) / (ROW + GAP))))
  },
})

for (const [kind, x, y] of [
  ['visitors', 0, 0],
  ['goal', 3, 0],
  ['trend', 6, 0],
  ['sales', 0, 2],
  ['orders', 6, 3],
  ['note', 9, 3],
] as const) {
  const { w, h } = KINDS[kind]
  const cell: Cell = { id: ids++, kind, x, y, w, h }
  cells.push(cell)
  add(cell)
}
new ResizeObserver(() => {
  cells = settle(cells)
  board.classList.add('still')
  show(cells)
  requestAnimationFrame(() => board.classList.remove('still'))
}).observe($('.sheet-of-widgets'))
cells = settle(cells)
show(cells)
say()
