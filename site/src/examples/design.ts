// A small design tool. Shapes are elements in a view that pans and zooms.
import {
  align as lineUp,
  distribute,
  draggable,
  dropzone,
  group,
  guides,
  overlay,
  selectable,
  snapGrid,
  sortable,
  straight,
  viewport,
  when,
} from 'pointrix'
import type { GroupEvent } from 'pointrix'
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
  /** What it turns around, as shares of the size. Null for the centre. */
  pivot?: { x: number; y: number } | null
  text?: string
  /** The group it is in. */
  group?: number | null
}
interface Live {
  shape: Shape
  el: HTMLElement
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
/** Which group each group is in, or null. */
let groups: Record<number, number | null> = {}
/** How each group lies, in degrees. */
let tilts: Record<number, number> = {}
let gridOn = false

const view = viewport(stage, {
  content: board,
  max: 6,
  onChange: ({ x, y, scale }) => {
    $('#zoom').textContent = `${Math.round(scale * 100)}%`
    // Handles keep their size while the shapes grow.
    stage.style.setProperty('--zoom', String(scale))
    stage.style.backgroundPosition = `${x}px ${y}px`
    stage.style.backgroundSize = `${20 * scale}px ${20 * scale}px`
  },
})

const shapeOf = (el: Element) => live.find((l) => l.el === el)?.shape
const selection = selectable(stage, {
  items: '.shape',
  parent: (it) => (typeof it === 'number' ? groups[it] : shapeOf(it as Element)?.group),
  boxClass: 'marquee',
  onSelect: showSelection,
})
const chosen = () => selection.selected.map((el) => live.find((l) => l.el === el)!)

/** What is seen of a shape. A round one that is turned does not reach into its corners. */
function boxOf(el: Element) {
  const r = el.getBoundingClientRect()
  // The frame stands for a shape that is chosen alone.
  const shape = el === frame ? alone() : shapeOf(el)
  if (shape?.kind !== 'oval') return r
  const a = (shape.angle * Math.PI) / 180
  const width = Math.hypot(shape.width * Math.cos(a), shape.height * Math.sin(a)) * view.view.scale
  const height = Math.hypot(shape.width * Math.sin(a), shape.height * Math.cos(a)) * view.view.scale
  return { left: r.x + (r.width - width) / 2, top: r.y + (r.height - height) / 2, width, height }
}

const alone = () => (selection.selected.length === 1 ? chosen()[0].shape : undefined)

/** What holds for moving and resizing alike: the grid, and lines to all that stays where it is. Ctrl or Cmd is free. */
const snapping = () => [
  when((e) => gridOn && !e.ctrlKey && !e.metaKey, snapGrid({ x: GRID, y: GRID })),
  when(
    (e) => !e.ctrlKey && !e.metaKey,
    guides({ box: boxOf, targets: () => selection.others, gaps: true, onChange: drawGuides($('#lines')) }),
  ),
]
const GRID = 20

function add(shape: Shape): Live {
  // Always there, so that undoing takes them back too.
  shape.locked ??= false
  shape.pivot ??= null
  shape.group ??= null
  const el = document.createElement('div')
  el.className = `shape ${shape.kind}`
  el.ariaLabel = NAMES[shape.kind]
  board.append(el)
  const item: Live = { shape, el }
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

function paint({ shape, el }: Live): void {
  Object.assign(el.style, {
    width: `${shape.width}px`,
    height: `${shape.height}px`,
    // In this order, the frame reads the position and the angle back from it.
    transform: `translate3d(${shape.x}px, ${shape.y}px, 0) rotate(${shape.angle}deg)`,
  })
  el.style.setProperty('--color', shape.color)
  if (shape.kind !== 'text') return
  el.querySelector('p')!.textContent = shape.text ?? ''
  el.ariaLabel = shape.text || NAMES.text
}

function remove(item: Live): void {
  item.el.remove()
  live = live.filter((l) => l !== item)
}

// History: the whole drawing after every change, as text.
let past: string[] = []
let future: string[] = []
const state = () => JSON.stringify({ shapes: live.map((l) => l.shape), groups, tilts })

function save(): void {
  const now = state()
  if (now === past.at(-1)) return
  past.push(now)
  future = []
  putFrame()
  showLayers()
  showFields()
}

function restore(text: string): void {
  const saved: { shapes: Shape[]; groups: typeof groups; tilts: typeof tilts } = JSON.parse(text)
  const { shapes } = saved
  groups = saved.groups
  tilts = saved.tilts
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
  putFrame()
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

// One frame around whatever is chosen, above all shapes, so that none of them can cover a handle.
const frame = document.createElement('div')
frame.className = 'handles'
frame.innerHTML = [
  ['n w', 'Top left'],
  ['n e', 'Top right'],
  ['s e', 'Bottom right'],
  ['s w', 'Bottom left'],
  ['knob', 'Turn'],
  ['pivot', 'Pivot'],
]
  .map(([name, label]) => `<span class="${name}" aria-label="${label}"></span>`)
  .join('')
frame.ariaLabel = 'What is chosen'
board.append(frame)

/** The pivot of several, which lasts as long as they are chosen. One shape keeps its own. */
let shared: Shape['pivot'] = null
const pivotNow = () => {
  const all = chosen()
  return all.length === 1 ? all[0].shape.pivot : shared
}
function setPivot(to: Shape['pivot']): void {
  const all = chosen()
  if (all.length === 1) all[0].shape.pivot = to
  else shared = to
}

function take({ items, groups: turned }: GroupEvent): void {
  for (const { item, x, y, width, height, angle } of items)
    Object.assign(shapeOf(item)!, { x, y, width, height, angle })
  for (const { group: id, angle } of turned) tilts[id as number] = angle
}
/** The group that is chosen, if it is one and nothing else. */
const oneGroup = () => {
  const [unit, more] = selection.units
  return more === undefined && typeof unit === 'number' ? unit : undefined
}

const around = group(frame, {
  selection,
  drag: {
    keyboard: { step: 1, largeStep: 10 },
    modifiers: [when((e) => e.shiftKey, straight()), ...snapping()],
  },
  resize: {
    edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' },
    minWidth: 8,
    minHeight: 8,
    aspectRatio: (e) => (e.shiftKey || chosen().some((l) => l.shape.locked)) && 'preserve',
    fromPivot: (e) => e.altKey || 'across',
    // Pulled over to the other side, all of it is mirrored.
    invert: 'reposition',
    modifiers: snapping(),
  },
  angle: (id) => tilts[id as number],
  // Text only goes along, among others.
  keepSize: (el) => selection.selected.length > 1 && shapeOf(el)?.kind === 'text',
  rotate: {
    handle: '.knob',
    pivotHandle: '.pivot',
    snap: (e) => (e.shiftKey ? 15 : undefined),
    onPivotEnd({ pivot }) {
      setPivot(pivot)
      save()
    },
  },
  onGroupMove(e) {
    take(e)
    showFields()
  },
  onGroupEnd(e) {
    take(e)
    // The frame is still being let go of.
    queueMicrotask(save)
  },
})

for (const button of document.querySelectorAll<HTMLElement>('[data-arrange]'))
  button.addEventListener('click', () => {
    const how = button.dataset.arrange!
    if (how === 'across') around.arrange(distribute('x'))
    else if (how === 'down') around.arrange(distribute('y'))
    else around.arrange(lineUp(how as 'left'))
  })

/** Around several that were turned it lies level again. */
function putFrame(): void {
  around.refresh()
  const pivot = pivotNow()
  frame.classList.toggle('pivots', !!pivot)
  if (pivot) around.rotate!.setPivot(pivot.x, pivot.y)
}

function showSelection(): void {
  shared = null
  board.classList.toggle('several', selection.selected.length > 1)
  $('#arrange').hidden = selection.units.length < 2
  $<HTMLButtonElement>('[data-do=group]').disabled = selection.units.length < 2
  $<HTMLButtonElement>('[data-do=ungroup]').disabled = !selection.units.some((u) => typeof u === 'number')
  // What is outside of the group that was gone into steps back.
  const inside =
    selection.scope === null ? null : new Set(live.filter((l) => within(l.shape, selection.scope as number)))
  for (const l of live) l.el.classList.toggle('apart', !!inside && !inside.has(l))
  putFrame()
  showLayers()
  showFields()
}

/** Whether a shape is in a group, however deep. */
function within({ group: own }: Shape, id: number): boolean {
  for (let up = own ?? null; up !== null; up = groups[up]) if (up === id) return true
  return false
}
const depthOf = ({ group: own }: Shape) => {
  let depth = 0
  for (let up = own ?? null; up !== null; up = groups[up]) depth++
  return depth
}
/** Give a shape or a group another parent. */
function put(unit: object | string | number, into: number | null): void {
  if (typeof unit === 'number') groups[unit] = into
  else shapeOf(unit as Element)!.group = into
}

function groupUp(): void {
  const { units, scope, selected } = selection
  if (units.length < 2) return
  const id = ids++
  groups[id] = scope as number | null
  for (const unit of units) put(unit, id)
  // They come to lie together, where the uppermost was.
  const all = new Set(selected)
  const top = live.findLastIndex((l) => all.has(l.el))
  const mine = live.filter((l) => all.has(l.el))
  const rest = live.filter((l) => !all.has(l.el))
  rest.splice(top + 1 - mine.length, 0, ...mine)
  live = rest
  for (const l of live) board.append(l.el)
  selection.refresh()
  save()
}
function ungroup(): void {
  for (const id of selection.units.filter((u) => typeof u === 'number')) {
    const up = groups[id]
    for (const l of live) if (l.shape.group === id) l.shape.group = up
    for (const inner of Object.keys(groups).map(Number)) if (groups[inner] === id) groups[inner] = up
    delete groups[id]
    delete tilts[id]
  }
  selection.refresh()
  save()
}

function showLayers(): void {
  const rows = [...live].reverse().map((l) => {
    const row = layers.querySelector<HTMLElement>(`[data-id="${l.shape.id}"]`) ?? document.createElement('li')
    row.dataset.id = String(l.shape.id)
    row.textContent = l.shape.text || NAMES[l.shape.kind]
    row.classList.toggle('on', l.el.classList.contains('selected'))
    row.style.setProperty('--depth', String(depthOf(l.shape)))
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
    const whole = name === 'angle' ? oneGroup() : undefined
    const value = whole === undefined ? shape[name] : (tilts[whole] ?? 0)
    if (document.activeElement !== input) input.value = String(Math.round(value))
  }
  $('#lock').ariaPressed = String(!!shape.locked)
  $('#pivot').ariaPressed = String(!!pivotNow())
  for (const input of fields.querySelectorAll<HTMLInputElement>('[name=color]'))
    input.checked = input.value === shape.color
}
const lock = $('#lock')
lock.addEventListener('click', () => {
  const locked = lock.ariaPressed !== 'true'
  for (const l of chosen()) l.shape.locked = locked
  save()
})
$('#pivot').addEventListener('click', () => {
  setPivot(pivotNow() ? null : { x: 0.5, y: 0.5 })
  putFrame()
  showFields()
  save()
})
fields.addEventListener('submit', (e) => e.preventDefault())
fields.addEventListener('change', (e) => {
  const { name, value } = e.target as HTMLInputElement
  if (name === 'angle' && oneGroup() !== undefined) {
    if (Number.isFinite(Number(value))) around.setAngle(Number(value))
    return
  }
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
  selection.select([])
  all.forEach(remove)
  save()
}
function duplicate(): void {
  // Groups are copied along, and the copies lie where the originals do.
  const twins = new Map<number, number>()
  const twin = (id: number | null | undefined): number | null => {
    if (id === null || id === undefined || id === selection.scope) return id ?? null
    if (!twins.has(id)) {
      twins.set(id, ids++)
      groups[twins.get(id)!] = twin(groups[id])
      tilts[twins.get(id)!] = tilts[id] ?? 0
    }
    return twins.get(id)!
  }
  const copies = chosen().map(({ shape }) =>
    add({ ...shape, id: ids++, group: twin(shape.group), x: shape.x + 20, y: shape.y + 20 }),
  )
  selection.select(copies.map((l) => l.el))
  save()
}
function nudge(x: number, y: number): void {
  for (const l of chosen()) {
    Object.assign(l.shape, { x: l.shape.x + x, y: l.shape.y + y })
    paint(l)
  }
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
  group: groupUp,
  ungroup,
  grid() {
    gridOn = !gridOn
    $('[data-do=grid]').ariaPressed = String(gridOn)
    stage.classList.toggle('lined', gridOn)
  },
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
  else if (e.key === 'Escape') {
    if (!selection.out()) selection.select([])
  } else if (main && e.key === 'z') (e.shiftKey ? redo : undo)()
  else if (main && e.key === 'd') duplicate()
  else if (main && e.key.toLowerCase() === 'g') (e.shiftKey ? ungroup : groupUp)()
  else if (e.key === 'Enter' && !target.closest('button') && selection.into()) showSelection()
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

// The styles can come later than this script, and windows change their size. It fits until someone takes over.
const fitting = new ResizeObserver(fit)
fitting.observe(stage)
const taken = new AbortController()
for (const type of ['pointerdown', 'wheel', 'keydown'])
  addEventListener(
    type,
    () => {
      fitting.disconnect()
      taken.abort()
    },
    { capture: true, passive: true, signal: taken.signal },
  )
