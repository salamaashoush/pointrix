// A small design tool. Shapes are elements in a view that pans and zooms.
import {
  draggable,
  dropzone,
  group,
  guides,
  overlay,
  resizable,
  rotatable,
  selectable,
  sortable,
  together,
  viewport,
} from 'pointrix'
import type { Draggable, Resizable, Rotatable } from 'pointrix'
import { drawGuides } from './lines'

interface Shape {
  id: number
  kind: 'box' | 'oval' | 'text'
  x: number
  y: number
  width: number
  height: number
  angle: number
  color: string
  /** Width and height keep their proportions. */
  locked?: boolean
  text?: string
}
interface Live {
  shape: Shape
  el: HTMLElement
  drag: Draggable
  size: Resizable
  turn: Rotatable
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const stage = $('#stage')
const board = $('#board')
const layers = $('#layers')
const fields = $<HTMLFormElement>('#fields')
const NAMES = { box: 'Rectangle', oval: 'Ellipse', text: 'Text' }

/** In drawing order, so the last one is on top. */
let live: Live[] = []
let ids = 1

const view = viewport(stage, {
  content: board,
  max: 6,
  onChange: ({ x, y, scale }) => {
    $('#zoom').textContent = `${Math.round(scale * 100)}%`
    // Handles keep their size while the shapes grow.
    stage.style.setProperty('--zoom', String(scale))
    stage.style.backgroundPosition = `${x}px ${y}px`
    stage.style.backgroundSize = `${24 * scale}px ${24 * scale}px`
  },
})

const selection = selectable(stage, {
  items: '.shape',
  // Shift on a handle keeps the proportions, and does not unselect.
  ignoreFrom: '.handles',
  boxClass: 'marquee',
  onSelect: showSelection,
})
const chosen = () => selection.selected.map((el) => live.find((l) => l.el === el)!)

/** Moving and resizing align to the same shapes: all that stay where they are. */
const align = () =>
  guides({
    targets: () => live.filter((l) => !l.el.classList.contains('selected')).map((l) => l.el),
    along: () => selection.selected,
    gaps: true,
    onChange: drawGuides($('#lines')),
  })

function add(shape: Shape): Live {
  const el = document.createElement('div')
  el.className = `shape ${shape.kind}`
  el.ariaLabel = NAMES[shape.kind]
  board.append(el)
  const read = () => {
    Object.assign(shape, item.drag.getPosition(), item.size.getSize(), { angle: item.turn.getAngle() })
    showFields()
  }
  const item: Live = {
    shape,
    el,
    drag: draggable(el, {
      modifiers: [
        align(),
        together(() =>
          chosen()
            .filter((l) => l !== item)
            .map((l) => l.drag),
        ),
      ],
      onDragMove() {
        read()
        around.refresh()
      },
      onDragEnd: save,
    }),
    size: resizable(el, {
      edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' },
      minWidth: 8,
      minHeight: 8,
      aspectRatio: (e) => (e.shiftKey || shape.locked) && 'preserve',
      fromPivot: (e) => e.altKey || 'across',
      modifiers: [align()],
      onResizeMove: read,
      onResizeEnd: save,
    }),
    turn: rotatable(el, {
      handle: '.knob',
      snap: (e) => (e.shiftKey ? 15 : undefined),
      onRotateMove: read,
      onRotateEnd: save,
    }),
  }
  if (shape.kind === 'text') {
    const text = document.createElement('p')
    el.append(text)
    el.addEventListener('dblclick', () => {
      text.contentEditable = 'plaintext-only'
      text.focus()
    })
    text.addEventListener('blur', () => {
      text.contentEditable = 'false'
      shape.text = text.textContent ?? ''
      save()
    })
  }
  live.push(item)
  paint(item)
  return item
}

function paint({ shape, el, drag, size, turn }: Live): void {
  drag.setPosition(shape.x, shape.y)
  size.setSize(shape.width, shape.height)
  turn.setAngle(shape.angle)
  el.style.setProperty('--color', shape.color)
  if (shape.kind !== 'text') return
  el.querySelector('p')!.textContent = shape.text ?? ''
  el.ariaLabel = shape.text || NAMES.text
}

function remove(item: Live): void {
  for (const it of [item.drag, item.size, item.turn]) it.destroy()
  item.el.remove()
  live = live.filter((l) => l !== item)
}

// History: the whole drawing after every change, as text.
let past: string[] = []
let future: string[] = []
const state = () => JSON.stringify(live.map((l) => l.shape))

function save(): void {
  // Those that moved along have not told anyone.
  for (const l of chosen()) Object.assign(l.shape, l.drag.getPosition())
  const now = state()
  if (now === past.at(-1)) return
  past.push(now)
  future = []
  showLayers()
  showFields()
}

function restore(text: string): void {
  const shapes: Shape[] = JSON.parse(text)
  for (const l of live.filter((it) => !shapes.some((s) => s.id === it.shape.id))) remove(l)
  live = shapes.map((shape) => {
    const known = live.find((l) => l.shape.id === shape.id)
    if (!known) {
      const made = add(shape)
      live.pop()
      return made
    }
    Object.assign(known.shape, shape)
    paint(known)
    return known
  })
  for (const l of live) board.append(l.el)
  selection.select(selection.selected.filter((el) => el.isConnected))
  around.refresh()
  showLayers()
  showFields()
}
function undo(): void {
  if (past.length < 2) return
  future.push(past.pop()!)
  restore(past.at(-1)!)
}
function redo(): void {
  const next = future.pop()
  if (!next) return
  past.push(next)
  restore(next)
}

// The handles sit on the shape when it is chosen alone.
const handles = document.createElement('div')
handles.className = 'handles'
handles.innerHTML = [
  ['n w', 'Top left'],
  ['n e', 'Top right'],
  ['s e', 'Bottom right'],
  ['s w', 'Bottom left'],
  ['knob', 'Turn'],
]
  .map(([name, label]) => `<span class="${name}" aria-label="${label}"></span>`)
  .join('')
let held: Live | undefined

// Several get a frame around them, which resizes and turns them as one.
const frame = document.createElement('div')
frame.className = 'handles around'
frame.innerHTML = handles.innerHTML
board.append(frame)
const around = group(frame, {
  items: () => (selection.selected.length > 1 ? selection.selected : []),
  // They are dragged by themselves, and take each other along.
  drag: false,
  resize: {
    edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' },
    minWidth: 8,
    minHeight: 8,
    aspectRatio: (e) => e.shiftKey && 'preserve',
    fromPivot: (e) => e.altKey,
  },
  rotate: { handle: '.knob', snap: (e) => (e.shiftKey ? 15 : undefined) },
  onGroupEnd({ items }) {
    for (const { element, ...rect } of items) Object.assign(live.find((l) => l.el === element)!.shape, rect)
    save()
  },
})

function showSelection(): void {
  const all = chosen()
  const one = all.length === 1 ? all[0] : undefined
  if (held !== one) {
    handles.remove()
    if (one) {
      one.el.append(handles)
      // They are there now, so they can take focus.
      one.size.updateOptions({ edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' } })
      one.turn.updateOptions({ handle: '.knob' })
    }
    held = one
  }
  around.refresh()
  showLayers()
  showFields()
}

function showLayers(): void {
  const rows = [...live].reverse().map((l) => {
    const row = layers.querySelector<HTMLElement>(`[data-id="${l.shape.id}"]`) ?? document.createElement('li')
    row.dataset.id = String(l.shape.id)
    row.textContent = l.shape.text || NAMES[l.shape.kind]
    row.classList.toggle('on', l.el.classList.contains('selected'))
    return row
  })
  layers.replaceChildren(...rows)
}
layers.addEventListener('click', (e) => {
  const row = (e.target as Element).closest<HTMLElement>('li')
  const item = row && live.find((l) => String(l.shape.id) === row.dataset.id)
  if (!item) return
  if (e.shiftKey) selection.toggle(item.el)
  else selection.select([item.el])
})
sortable(layers, {
  id: (el) => el.dataset.id!,
  onSortEnd: ({ order }) => {
    const place = new Map([...order!].reverse().map((id, i) => [Number(id), i]))
    live.sort((a, b) => place.get(a.shape.id)! - place.get(b.shape.id)!)
    for (const l of live) board.append(l.el)
    save()
  },
})

const NUMBERS = ['x', 'y', 'width', 'height', 'angle'] as const
function showFields(): void {
  const all = chosen()
  fields.hidden = !all.length
  if (!all.length) return
  const { shape } = all[0]
  for (const name of NUMBERS) {
    const input = fields.elements.namedItem(name) as HTMLInputElement
    if (document.activeElement !== input) input.value = String(Math.round(shape[name]))
  }
  $('#lock').ariaPressed = String(!!shape.locked)
  for (const input of fields.querySelectorAll<HTMLInputElement>('[name=color]'))
    input.checked = input.value === shape.color
}
const lock = $('#lock')
lock.addEventListener('click', () => {
  const locked = lock.ariaPressed !== 'true'
  for (const l of chosen()) l.shape.locked = locked
  save()
})
fields.addEventListener('submit', (e) => e.preventDefault())
fields.addEventListener('change', (e) => {
  const { name, value } = e.target as HTMLInputElement
  for (const l of chosen()) {
    const { shape } = l
    const n = Number(value)
    if (name === 'color') shape.color = value
    else if (Number.isFinite(n)) {
      if (shape.locked && name === 'width') shape.height *= n / shape.width
      if (shape.locked && name === 'height') shape.width *= n / shape.height
      shape[name as (typeof NUMBERS)[number]] = n
    }
    paint(l)
  }
  save()
})

// New shapes: drag one from the bar to where it should be, or press it to get one in the middle.
const SIZES = { box: [140, 100], oval: [120, 120], text: [180, 44] } as const
function create(kind: Shape['kind'], at: { x: number; y: number }): void {
  const [width, height] = SIZES[kind]
  const color = { box: '#2340ff', oval: '#ff4b2b', text: '#131316' }[kind]
  const text = kind === 'text' ? 'Double-click to edit' : undefined
  const item = add({ id: ids++, kind, x: at.x - width / 2, y: at.y - height / 2, width, height, angle: 0, color, text })
  selection.select([item.el])
  save()
}
for (const tool of document.querySelectorAll<HTMLElement>('[data-kind]')) {
  const kind = tool.dataset.kind as Shape['kind']
  draggable(tool, { droppable: true, data: kind, overlay: overlay(), aria: false })
  tool.addEventListener('click', () => {
    const r = stage.getBoundingClientRect()
    create(kind, view.toContent(r.x + r.width / 2, r.y + r.height / 2))
  })
}
dropzone(stage, {
  hoverClass: 'over',
  accept: (el) => el.matches('[data-kind]'),
  onDrop: ({ data, dragEvent }) => {
    const { x, y } = dragEvent!.pointers[0].current
    create(data as Shape['kind'], view.toContent(x, y))
  },
})

function erase(): void {
  const all = chosen()
  handles.remove()
  held = undefined
  selection.select([])
  all.forEach(remove)
  save()
}
function duplicate(): void {
  const copies = chosen().map(({ shape }) => add({ ...shape, id: ids++, x: shape.x + 20, y: shape.y + 20 }))
  selection.select(copies.map((l) => l.el))
  save()
}
function nudge(x: number, y: number): void {
  for (const l of chosen()) l.drag.setPosition(l.shape.x + x, l.shape.y + y)
  save()
}
function fit(): void {
  if (!live.length) return
  const corner = stage.getBoundingClientRect()
  const all = live.map((l) => l.el.getBoundingClientRect())
  const [left, top, right, bottom] = [
    Math.min(...all.map((r) => r.left)),
    Math.min(...all.map((r) => r.top)),
    Math.max(...all.map((r) => r.right)),
    Math.max(...all.map((r) => r.bottom)),
  ]
  const a = view.toContent(left, top)
  const b = view.toContent(right, bottom)
  view.fit({ ...a, width: b.x - a.x, height: b.y - a.y }, Math.min(60, corner.width / 10))
}

const ACTIONS: Record<string, () => void> = {
  undo,
  redo,
  erase,
  duplicate,
  fit,
  in: () => view.zoomTo(view.view.scale * 1.25),
  out: () => view.zoomTo(view.view.scale / 1.25),
}
for (const button of document.querySelectorAll<HTMLElement>('[data-do]'))
  button.addEventListener('click', () => ACTIONS[button.dataset.do!]())

addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement
  if (target.isContentEditable || target.matches('input')) return
  const main = e.metaKey || e.ctrlKey
  const far = e.shiftKey ? 10 : 1
  const steps: Record<string, [number, number]> = {
    ArrowLeft: [-far, 0],
    ArrowRight: [far, 0],
    ArrowUp: [0, -far],
    ArrowDown: [0, far],
  }
  // Something that was picked up with the space bar has the arrows for itself.
  if (e.defaultPrevented) return
  if (steps[e.key] && selection.selected.length && !target.closest('#layers')) nudge(...steps[e.key])
  else if (e.key === 'Delete' || e.key === 'Backspace') erase()
  else if (e.key === 'Escape') selection.select([])
  else if (main && e.key === 'z') (e.shiftKey ? redo : undo)()
  else if (main && e.key === 'd') duplicate()
  else if (main && e.key === 'a') selection.select(live.map((l) => l.el))
  else return
  e.preventDefault()
})

const start: Array<Omit<Shape, 'id'>> = [
  { kind: 'box', x: 0, y: 0, width: 340, height: 440, angle: 0, color: '#ffcb1f' },
  { kind: 'oval', x: 60, y: 50, width: 220, height: 220, angle: 0, color: '#ff4b2b' },
  { kind: 'box', x: 161, y: 133, width: 190, height: 74, angle: -18, color: '#2340ff' },
  { kind: 'text', x: 36, y: 310, width: 270, height: 44, angle: 0, color: '#131316', text: 'Summer fair' },
  { kind: 'text', x: 36, y: 356, width: 270, height: 40, angle: 0, color: '#131316', text: 'Saturday, by the lake' },
  { kind: 'oval', x: 400, y: 40, width: 90, height: 90, angle: 0, color: '#7cc7ff' },
  { kind: 'box', x: 400, y: 170, width: 150, height: 90, angle: 0, color: '#ffb3cf' },
]
for (const shape of start) add({ ...shape, id: ids++ })
past = [state()]
selection.select([live[2].el])
fit()
