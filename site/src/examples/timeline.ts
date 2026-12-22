// A video timeline: clips that move between tracks, are cut and trimmed, and stop at each other and the playhead.
import { draggable, guides, resizable, when } from 'pointrix'
import type { Draggable, Guide, Resizable } from 'pointrix'

interface Clip {
  id: number
  track: number
  /** In seconds. */
  start: number
  length: number
  scene: keyof typeof SCENES
}
interface Live {
  el: HTMLElement
  drag: Draggable
  size: Resizable
}

const SCENES = {
  dawn: { name: 'Dawn', color: '#ffbe1a', sky: '#ffd98a', land: '#e0733a', sun: [60, 74] },
  noon: { name: 'Noon', color: '#8fc7ff', sky: '#8fc7ff', land: '#1f9d63', sun: [160, 34] },
  dusk: { name: 'Dusk', color: '#ff93bd', sky: '#ff93bd', land: '#5b3a8c', sun: [250, 82] },
  night: { name: 'Night', color: '#6f83ff', sky: '#131a4a', land: '#0c0c2a', sun: [240, 34] },
  title: { name: 'By the lake', color: '#ffffff' },
  waves: { name: 'Waves', color: '#5fd3a5' },
} as const
const TRACKS = ['Title', 'Picture', 'Picture', 'Sound']
const HEIGHT = 58
const TOTAL = 30
/** No clip is shorter. */
const LEAST = 0.5

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const lanes = $('#lanes')
const head = $('#head')
const snapLine = $('#snap')

let clips: Clip[] = [
  { id: 1, track: 2, start: 0, length: 6, scene: 'dawn' },
  { id: 2, track: 2, start: 6, length: 8, scene: 'noon' },
  { id: 3, track: 1, start: 12, length: 6.5, scene: 'dusk' },
  { id: 4, track: 2, start: 18.5, length: 7, scene: 'night' },
  { id: 5, track: 0, start: 2, length: 5, scene: 'title' },
  { id: 6, track: 3, start: 0, length: 22, scene: 'waves' },
]
let ids = 7
/** Pixels a second. */
let zoom = 44
let now = 4
let chosen: number | undefined
const live = new Map<number, Live>()

const time = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
const round = (t: number) => Math.round(t * 100) / 100

/** The nearest start at which it is in nobody's way. */
function freeAt(track: number, wanted: number, length: number, id: number): number {
  const others = clips.filter((c) => c.track === track && c.id !== id).sort((a, b) => a.start - b.start)
  const fits = (s: number) =>
    s >= 0 && others.every((o) => s + length <= o.start + 0.001 || s >= o.start + o.length - 0.001)
  const places = [Math.max(0, wanted), 0, ...others.flatMap((o) => [o.start - length, o.start + o.length])].filter(fits)
  return places.reduce((best, s) => (Math.abs(s - wanted) < Math.abs(best - wanted) ? s : best), Infinity)
}

const drawSnap = (all: Guide[]) => {
  const line = all.find((g) => g.axis === 'x')
  snapLine.hidden = !line
  if (line) snapLine.style.left = `${line.at}px`
}
/** Ends of other clips, and the playhead. Ctrl or Cmd turns it off. */
const align = (el: HTMLElement) =>
  when(
    (e) => !e.ctrlKey && !e.metaKey,
    guides({
      targets: () => [head, ...[...live.values()].map((l) => l.el).filter((o) => o !== el)],
      // Up and down it goes by tracks.
      box: (o) => {
        const r = o.getBoundingClientRect()
        return { left: r.left, width: r.width, top: -9999, height: 0 }
      },
      centers: false,
      range: 8,
      onChange: drawSnap,
    }),
  )

function add(clip: Clip): void {
  const el = document.createElement('div')
  el.className = `clip ${clip.scene}`
  el.style.setProperty('--c', SCENES[clip.scene].color)
  el.innerHTML = `<span class="trim left" aria-label="Start of ${SCENES[clip.scene].name}"></span><b>${SCENES[clip.scene].name}</b><span class="trim right" aria-label="End of ${SCENES[clip.scene].name}"></span>`
  lanes.append(el)
  const own = () => clips.find((c) => c.id === clip.id)!
  const trackAt = (y: number) => Math.max(0, Math.min(TRACKS.length - 1, own().track + Math.round(y / HEIGHT)))
  const done = () => {
    lanes.dataset.over = ''
    el.classList.remove('held')
    it.drag.setPosition(0, 0)
    save()
  }
  const it: Live = {
    el,
    drag: draggable(el, {
      ignoreFrom: '.trim',
      keyboard: { step: 11 },
      modifiers: [align(el)],
      onDragStart() {
        choose(clip.id)
        el.classList.add('held')
      },
      onDragMove: ({ y }) => (lanes.dataset.over = String(trackAt(y))),
      onDragEnd({ x, y, cancelled }) {
        const c = own()
        const track = trackAt(y)
        const start = freeAt(track, c.start + x / zoom, c.length, c.id)
        if (!cancelled && Number.isFinite(start)) Object.assign(c, { track, start: round(start) })
        done()
      },
    }),
    size: resizable(el, {
      edges: { left: '.left', right: '.right' },
      minWidth: LEAST * zoom,
      keyboard: { step: 11 },
      modifiers: [align(el)],
      onResizeStart: () => choose(clip.id),
      onResizeMove: ({ width, edges }) => {
        const c = own()
        const start = edges.left ? c.start + c.length - width / zoom : c.start
        $('#said').textContent = `${time(Math.max(0, start))} to ${time(start + width / zoom)}`
      },
      onResizeEnd({ width, edges, cancelled }) {
        const c = own()
        const others = clips.filter((o) => o.track === c.track && o.id !== c.id)
        if (!cancelled) {
          const end = c.start + c.length
          if (edges.left) {
            // Not over the one before it.
            const from = Math.max(
              0,
              end - width / zoom,
              ...others.filter((o) => o.start < c.start).map((o) => o.start + o.length),
            )
            Object.assign(c, { start: round(from), length: round(end - from) })
          } else {
            const until = Math.min(
              TOTAL,
              c.start + width / zoom,
              ...others.filter((o) => o.start > c.start).map((o) => o.start),
            )
            c.length = round(until - c.start)
          }
        }
        done()
      },
    }),
  }
  el.addEventListener('pointerdown', () => choose(clip.id))
  live.set(clip.id, it)
}

function choose(id: number | undefined): void {
  chosen = id
  for (const [i, { el }] of live) el.classList.toggle('on', i === id)
}

function show(): void {
  for (const [id, { el, drag, size }] of live) {
    if (clips.some((c) => c.id === id)) continue
    drag.destroy()
    size.destroy()
    el.remove()
    live.delete(id)
  }
  for (const c of clips) {
    if (!live.has(c.id)) add(c)
    const { el, drag, size } = live.get(c.id)!
    drag.setPosition(0, 0)
    size.updateOptions({ minWidth: LEAST * zoom })
    Object.assign(el.style, {
      left: `${c.start * zoom}px`,
      top: `${c.track * HEIGHT + 4}px`,
      width: `${c.length * zoom}px`,
      height: `${HEIGHT - 8}px`,
    })
    el.ariaLabel = `${SCENES[c.scene].name}, ${time(c.start)} to ${time(c.start + c.length)}, track ${c.track + 1}`
  }
  choose(chosen)
  lanes.style.width = $('#ruler').style.width = `${TOTAL * zoom}px`
  $('#ruler').innerHTML = Array.from(
    { length: TOTAL / 2 + 1 },
    (_, i) => `<i style="left:${i * 2 * zoom}px">${i * 2}s</i>`,
  ).join('')
  seek(now)
}

// History, as text.
const past: string[] = []
let future: string[] = []
function save(): void {
  const text = JSON.stringify(clips)
  if (text !== past.at(-1)) {
    past.push(text)
    future = []
  }
  show()
}
function undo(): void {
  if (past.length < 2) return
  future.push(past.pop()!)
  clips = JSON.parse(past.at(-1)!)
  show()
}
function redo(): void {
  const next = future.pop()
  if (!next) return
  past.push(next)
  clips = JSON.parse(next)
  show()
}

/** What is seen at a moment: the upper track covers the lower one. */
function seek(t: number): void {
  now = Math.max(0, Math.min(TOTAL, t))
  head.style.left = `${now * zoom}px`
  head.ariaValueNow = now.toFixed(1)
  head.ariaValueText = time(now)
  $('#clock').textContent = time(now)
  const at = clips.filter((c) => now >= c.start && now < c.start + c.length).sort((a, b) => a.track - b.track)
  const picture = at.find((c) => 'sky' in SCENES[c.scene])
  const scene = picture && SCENES[picture.scene]
  const screen = $<SVGSVGElement>('#screen')
  screen.dataset.scene = picture?.scene ?? 'none'
  const words = at.find((c) => c.scene === 'title')
  const drift = picture ? (now - picture.start) * 5 : 0
  screen.innerHTML =
    (scene && 'sky' in scene
      ? `<path fill="${scene.sky}" d="M0 0h320v180H0z"/><circle cx="${scene.sun[0]}" cy="${scene.sun[1]}" r="17" fill="${picture.scene === 'night' ? '#f4f4f6' : '#fff3c9'}"/><path transform="translate(${-drift} 0)" fill="${scene.land}" d="M0 124c60-34 104-28 160-8s104 10 160-8 104-20 200 0v80H0z"/>`
      : `<path fill="#0c0c0f" d="M0 0h320v180H0z"/>`) +
    (words
      ? `<text x="160" y="98" text-anchor="middle" fill="#fff" font-size="26" font-weight="650" letter-spacing="-1">By the lake</text>`
      : '')
}

let grabbed = { x: 0, time: 0 }
draggable(head, {
  axis: 'x',
  handle: '.grip',
  keyboard: { step: 22 },
  onDragStart: ({ x }) => (grabbed = { x, time: now }),
  render: ({ x }) => seek(grabbed.time + (x - grabbed.x) / zoom),
})

$('#ruler').addEventListener('pointerdown', (e) => seek((e.clientX - lanes.getBoundingClientRect().x) / zoom))

let playing = 0
function play(): void {
  const button = $('[data-do=play]')
  if (playing) {
    cancelAnimationFrame(playing)
    playing = 0
    button.textContent = 'Play'
    return
  }
  button.textContent = 'Pause'
  let last = performance.now()
  const tick = (t: number) => {
    const next = now + (t - last) / 1000
    last = t
    seek(next >= TOTAL ? 0 : next)
    playing = requestAnimationFrame(tick)
  }
  playing = requestAnimationFrame(tick)
}

/** Cut what is chosen, or everything, where the playhead is. */
function cut(): void {
  for (const c of clips.filter(
    (o) => now > o.start + LEAST && now < o.start + o.length - LEAST && (!chosen || o.id === chosen),
  )) {
    const length = round(now - c.start)
    clips.push({ ...c, id: ids++, start: round(now), length: round(c.length - length) })
    c.length = length
  }
  save()
}

const ACTIONS: Record<string, () => void> = {
  play,
  cut,
  undo,
  redo,
  erase() {
    clips = clips.filter((c) => c.id !== chosen)
    chosen = undefined
    save()
  },
}
for (const button of document.querySelectorAll<HTMLElement>('[data-do]'))
  button.addEventListener('click', () => ACTIONS[button.dataset.do!]())
$<HTMLInputElement>('#zoom').addEventListener('input', (e) => {
  zoom = Number((e.target as HTMLInputElement).value)
  show()
})
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || (e.target as Element).matches('input, [role=slider]')) return
  const main = e.ctrlKey || e.metaKey
  if (main && e.key === 'z') (e.shiftKey ? redo : undo)()
  else if (!main && e.key === 's') cut()
  else if (e.key === 'Delete' || e.key === 'Backspace') ACTIONS.erase()
  else return
  e.preventDefault()
})

$('#names').innerHTML = TRACKS.map((t) => `<li>${t}</li>`).join('')
save()
