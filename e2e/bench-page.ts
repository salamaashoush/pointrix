// One drag in one library, at a steady pace of several pointer events per frame.
// The cost is read from outside, from the browser's own account of the main
// thread, so it does not matter whether a library works in its event handler,
// an animation frame, a microtask or a timer.

import { DragDropManager, Draggable as KitDraggable } from '@dnd-kit/dom'
import { Sortable as KitSortable } from '@dnd-kit/dom/sortable'
import interact from 'interactjs'
import SortableJS from 'sortablejs'
import { draggable } from '../src/drag'
import { sortable } from '../src/sortable'

const params = new URLSearchParams(location.search)
const lib = params.get('lib')!
const mode = params.get('mode')!
const count = Number(params.get('count'))

const list = document.createElement('div')
list.style.cssText = mode === 'sort' ? 'width:240px' : 'position:relative;height:600px'
const items: HTMLElement[] = []
for (let i = 0; i < count; i++) {
  const el = document.createElement('div')
  el.textContent = `Item ${i}`
  el.style.cssText =
    mode === 'sort'
      ? 'height:24px;border:1px solid #ccc;box-sizing:border-box;background:#fff'
      : `position:absolute;width:60px;height:30px;left:${(i % 20) * 62}px;top:${(Math.floor(i / 20) % 18) * 32}px;background:#ddd`
  list.append(el)
  items.push(el)
}
document.body.append(list)
list.getBoundingClientRect()

const setups: Record<string, () => void> = {
  'pointrix drag': () => items.forEach((el) => draggable(el)),
  'pointrix sort': () => void sortable(list),
  'interact.js drag': () =>
    items.forEach((el) => {
      let x = 0
      let y = 0
      interact(el).draggable({
        listeners: {
          move(e: { dx: number; dy: number }) {
            x += e.dx
            y += e.dy
            el.style.transform = `translate3d(${x}px, ${y}px, 0)`
          },
        },
      })
    }),
  'dnd-kit drag': () => {
    const manager = new DragDropManager()
    items.forEach((element, i) => new KitDraggable({ id: i, element }, manager))
  },
  'dnd-kit sort': () => {
    const manager = new DragDropManager()
    items.forEach((element, index) => new KitSortable({ id: index, index, element }, manager))
  },
  // Its pointer mode. The default hands the drag to the browser's native one, which cannot be scripted.
  'SortableJS sort': () => void SortableJS.create(list, { animation: 200, forceFallback: true, fallbackTolerance: 3 }),
}

const start = performance.now()
setups[`${lib} ${mode}`]()
list.getBoundingClientRect()
const setup = performance.now() - start

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

function fire(type: string, target: EventTarget, x: number, y: number) {
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: 'mouse',
    clientX: x,
    clientY: y,
    button: type === 'pointermove' ? -1 : 0,
    buttons: type === 'pointerup' ? 0 : 1,
    view: window,
  }
  target.dispatchEvent(new PointerEvent(type, init))
}

async function grab() {
  const item = items[0]
  const r = item.getBoundingClientRect()
  const x = r.left + 20
  const y = r.top + 22
  fire('pointerdown', item, x, y - 10)
  await nextFrame()
  for (let i = 1; i <= 5; i++) fire('pointermove', item, x, y - 10 + i * 2)
  await new Promise((resolve) => setTimeout(resolve, 150))
  return { x, y, top: r.top }
}

const distance = (y: number) => (mode === 'sort' ? Math.min(innerHeight - 120, count * 24 - 60) - y : 400)

/** `idle` runs the same loop without events, to subtract what the page costs by itself. */
async function move({ x, y }: { x: number; y: number }, frames: number, idle: boolean) {
  const events = idle ? 0 : 4
  for (let f = 0; f < frames; f++) {
    // Down, up and down again, so a sort keeps moving items and ends somewhere else.
    const at = y + distance(y) * (1 - Math.abs(1 - (((3 * (f + 1)) / frames) % 2)))
    for (let e = 1; e <= events; e++) fire('pointermove', document, x, at + e / 100)
    await nextFrame()
  }
}

async function drop({ x, y, top }: { x: number; y: number; top: number }) {
  const travelled = items[0].getBoundingClientRect().top - top
  fire('pointerup', document, x, y + distance(y))
  await new Promise((resolve) => setTimeout(resolve, 400))
  const place = [...list.children].filter((el) => el.textContent!.startsWith('Item')).indexOf(items[0])
  return { travelled, place }
}

Object.assign(window, { bench: { grab, move, drop, setup }, benchReady: true })
