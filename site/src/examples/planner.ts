// A week to plan: drag to move, pull an edge to make it longer, draw on an empty place for a new one.
import { draggable, pointrix, resizable } from 'pointrix'

interface Entry {
  day: number
  /** Quarters of an hour since the first hour that shows. */
  from: number
  length: number
  title: string
  color: string
}

const FIRST = 8
const ROW = 14
const QUARTERS = 11 * 4
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const COLORS = ['yellow', 'sky', 'pink', 'red']
const week = document.querySelector<HTMLElement>('#week')!
const say = document.querySelector('#said')!
const wide = () => week.clientWidth / DAYS.length

const time = (quarter: number) => `${FIRST + Math.floor(quarter / 4)}:${String((quarter % 4) * 15).padStart(2, '0')}`
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

function add(entry: Entry): HTMLElement {
  const el = document.createElement('div')
  el.className = `entry ${entry.color}`
  el.innerHTML = '<b></b><span></span><i class="top" aria-label="Start"></i><i class="bottom" aria-label="End"></i>'
  week.append(el)

  const show = () => {
    const { day, from, length, title } = entry
    el.querySelector('b')!.textContent = title
    el.querySelector('span')!.textContent = `${time(from)} to ${time(from + length)}`
    el.ariaLabel = `${title}, ${DAYS[day]}, ${time(from)} to ${time(from + length)}`
    say.textContent = el.ariaLabel
  }
  const paint = () => {
    drag.setPosition(entry.day * wide(), entry.from * ROW)
    size.setSize(wide() - 8, entry.length * ROW - 3)
    show()
  }
  /** From pixels to days and quarters. The library has the pixels, and this has the meaning. */
  const read = (y: number, height: number, x = entry.day * wide()) => {
    entry.day = clamp(Math.round(x / wide()), 0, DAYS.length - 1)
    entry.length = clamp(Math.round((height + 3) / ROW), 1, QUARTERS)
    entry.from = clamp(Math.round(y / ROW), 0, QUARTERS - entry.length)
    show()
  }
  const drag = draggable(el, {
    bounds: 'parent',
    keyboard: { step: ROW },
    dragClass: 'held',
    // A column wide is not known before, and changes with the window.
    modifiers: [
      {
        name: 'week',
        modify({ position }) {
          position.x = clamp(Math.round(position.x / wide()), 0, DAYS.length - 1) * wide()
          position.y = Math.round(position.y / ROW) * ROW
        },
      },
    ],
    onDragMove: ({ x, y }) => read(y, size.getSize().height, x),
    onDragEnd: paint,
  })
  const size = resizable(el, {
    edges: { top: '.top', bottom: '.bottom' },
    minHeight: ROW - 3,
    onResizeMove: ({ height }) => read(drag.getPosition().y, height),
    onResizeEnd: paint,
  })
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return
    drag.destroy()
    size.destroy()
    el.remove()
    entries.splice(entries.indexOf(paint), 1)
    say.textContent = `${entry.title} is gone`
  })
  entries.push(paint)
  paint()
  return el
}
const entries: Array<() => void> = []

// The lowest layer of the library is enough to draw a new one.
let made: { el: HTMLElement; day: number; at: number; from: number; length: number } | undefined
pointrix(week, {
  threshold: 6,
  // On a phone a finger scrolls the day, and holding it draws.
  holdDelay: { touch: 300 },
  touchAction: 'pan-y',
  ignoreFrom: '.entry',
  onStart: ({ pointers }) => {
    const r = week.getBoundingClientRect()
    const { x, y } = pointers[0].start
    const at = clamp(Math.floor((y - r.y) / ROW), 0, QUARTERS - 1)
    const el = document.createElement('div')
    el.className = 'entry draft'
    week.append(el)
    made = { el, day: clamp(Math.floor((x - r.x) / wide()), 0, DAYS.length - 1), at, from: at, length: 1 }
  },
  onMove: ({ pointers }) => {
    if (!made) return
    const to = clamp(Math.floor((pointers[0].current.y - week.getBoundingClientRect().y) / ROW), 0, QUARTERS - 1)
    made.from = Math.min(made.at, to)
    made.length = Math.abs(to - made.at) + 1
    Object.assign(made.el.style, {
      left: `${made.day * wide()}px`,
      top: `${made.from * ROW}px`,
      width: `${wide() - 8}px`,
      height: `${made.length * ROW - 3}px`,
    })
  },
  onEnd: ({ cancelled }) => {
    if (!made) return
    const { el, day, from, length } = made
    made = undefined
    el.remove()
    if (!cancelled) add({ day, from, length, title: 'Something new', color: COLORS[entries.length % 4] }).focus()
  },
})

new ResizeObserver(() => {
  for (const paint of entries) paint()
}).observe(week)

const start: Array<[day: number, from: number, length: number, title: string, color: string]> = [
  [0, 4, 4, 'Bakery delivery', 'yellow'],
  [0, 14, 6, 'Dough for Tuesday', 'pink'],
  [1, 0, 8, 'Market stall', 'red'],
  [1, 20, 4, 'Accounts', 'sky'],
  [2, 6, 6, 'Bread class', 'pink'],
  [3, 2, 4, 'Bakery delivery', 'yellow'],
  [3, 16, 8, 'Oven service', 'sky'],
  [4, 0, 6, 'Market stall', 'red'],
  [4, 24, 6, 'Clean up', 'yellow'],
]
for (const [day, from, length, title, color] of start) add({ day, from, length, title, color })
say.textContent = ''
