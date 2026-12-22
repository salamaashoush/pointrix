// Cropping a photo: a frame that keeps a ratio and stays inside, straightening, and photos from the desktop.
import { draggable, nativeDrop, resizable, rotatable } from 'pointrix'
import type { Modifier } from 'pointrix'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const table = $('#table')
const photo = $<HTMLImageElement>('#photo')
const frame = $('#frame')
const dial = $('#dial')
const result = $<HTMLCanvasElement>('#result')

const LAKE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 240 160"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#ff93bd"/><stop offset="1" stop-color="#ffd98a"/></linearGradient><linearGradient id="w" x2="0" y2="1"><stop stop-color="#ffb48a"/><stop offset="1" stop-color="#4b56c9"/></linearGradient></defs><path fill="url(#s)" d="M0 0h240v90H0z"/><circle cx="150" cy="66" r="15" fill="#fff3c9"/><path fill="#8a4f9e" d="m0 90 34-34 22 20 32-40 30 38 18-14 38 30z"/><path fill="#5b3a8c" d="m96 90 40-26 22 14 30-32 52 44z"/><path fill="url(#w)" d="M0 88h240v72H0z"/><path fill="#fff3c9" opacity=".7" d="M137 94h26v2h-26zM142 101h16v2h-16zM139 109h22v2h-22zM145 118h10v2h-10z"/><path fill="#0c0c2a" d="M52 122h46l-7 12H60z"/><path fill="#ff4a1f" d="M76 84v35h22z"/><path fill="#fff" d="M73 90v29H57z"/><path fill="#0c0c2a" d="M0 146c50-14 120-10 240 4v10H0z"/></svg>`

/** Width by height, or 0 for any. */
let ratio = 0
let angle = 0
/** In pixels of the photo as it is shown. */
const crop = { x: 0, y: 0, width: 0, height: 0 }

/** Straightened, the photo is made just large enough that no corner is empty. */
const cover = () => {
  const [w, h] = [photo.offsetWidth, photo.offsetHeight]
  const a = (Math.abs(angle) * Math.PI) / 180
  return Math.max(Math.cos(a) + (Math.sin(a) * h) / w, Math.cos(a) + (Math.sin(a) * w) / h)
}

/** As far as it can grow without leaving the photo, from whatever stays in place, and with its ratio. */
const inside: Modifier = {
  name: 'inside',
  modify({ size, startSize, startPosition, edges, anchor, ratio: kept }) {
    if (!size || !edges || !anchor) return
    const room = (of: number, from: number, length: number, still: number, low: boolean, high: boolean) => {
      const at = from + still * length
      // To one side, or evenly to both when it only grows along with the other.
      return low ? at : high ? of - at : 2 * Math.min(at, of - at)
    }
    const width = room(table.clientWidth, startPosition.x, startSize!.width, anchor.x, edges.left, edges.right)
    const height = room(table.clientHeight, startPosition.y, startSize!.height, anchor.y, edges.top, edges.bottom)
    if (!kept) {
      size.width = Math.min(size.width, width)
      size.height = Math.min(size.height, height)
      return
    }
    size.width = Math.min(size.width, width, height * kept)
    size.height = size.width / kept
  },
}

const move = draggable(frame, {
  bounds: 'parent',
  ignoreFrom: '.grip',
  onDragMove: ({ x, y }) => show({ x, y }),
  onDragEnd: ({ x, y }) => show({ x, y }),
})
const size = resizable(frame, {
  edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' },
  minWidth: 48,
  minHeight: 48,
  aspectRatio: (e) => ratio || (e.shiftKey && 'preserve'),
  fromPivot: (e) => e.altKey || 'across',
  modifiers: [inside],
  onResizeMove: read,
  onResizeEnd: read,
})
function read(): void {
  show({ ...move.getPosition(), ...size.getSize() })
}

rotatable(dial, {
  handle: dial,
  min: -30,
  max: 30,
  keyboard: { step: 1, largeStep: 5 },
  onRotateMove: (e) => turn(e.angle),
  onRotateEnd: (e) => turn(e.angle),
})
function turn(to: number): void {
  angle = to
  dial.ariaValueNow = to.toFixed(1)
  $('#degrees').textContent = `${to.toFixed(1)}°`
  photo.style.transform = `rotate(${to}deg) scale(${cover()})`
  show({})
}

function show(next: Partial<typeof crop>): void {
  Object.assign(crop, next)
  Object.assign($('#shade').style, {
    width: `${crop.width}px`,
    height: `${crop.height}px`,
    transform: `translate(${crop.x}px, ${crop.y}px)`,
  })
  if (!photo.naturalWidth) return
  const scale = photo.naturalWidth / photo.offsetWidth
  const [w, h] = [Math.round(crop.width * scale), Math.round(crop.height * scale)]
  $('#size').textContent = `${w} × ${h}`
  const shown = Math.min(1, 520 / Math.max(w, h))
  result.width = Math.max(1, w * shown)
  result.height = Math.max(1, h * shown)
  draw(result, scale * shown)
}

function draw(to: HTMLCanvasElement, scale: number): void {
  const c = to.getContext('2d')!
  c.scale(scale, scale)
  c.translate(-crop.x + photo.offsetWidth / 2, -crop.y + photo.offsetHeight / 2)
  c.rotate((angle * Math.PI) / 180)
  c.scale(cover(), cover())
  c.drawImage(photo, -photo.offsetWidth / 2, -photo.offsetHeight / 2, photo.offsetWidth, photo.offsetHeight)
}

/** The largest frame of a ratio, in the middle, with a little room around it. */
function reset(): void {
  const [w, h] = [table.clientWidth, table.clientHeight]
  let width = w * 0.82
  let height = h * 0.82
  if (ratio) {
    width = Math.min(width, height * ratio)
    height = width / ratio
  }
  size.setSize(width, height)
  move.setPosition((w - width) / 2, (h - height) / 2)
  read()
}

for (const input of document.querySelectorAll<HTMLInputElement>('[name=ratio]'))
  input.addEventListener('change', () => {
    const [w, h] = input.value.split(':').map(Number)
    ratio = h ? w / h : 0
    reset()
  })

const drop = nativeDrop($('#desk'), {
  accept: 'image/*',
  // The desk is for cropping, so a button opens the file picker.
  pick: false,
  hoverClass: 'over',
  onDrop: ({ files: [file] }) => file && open(URL.createObjectURL(file)),
})
$('[data-do=open]').addEventListener('click', () => drop.open())
$('[data-do=save]').addEventListener('click', () => {
  const full = document.createElement('canvas')
  const scale = photo.naturalWidth / photo.offsetWidth
  full.width = Math.round(crop.width * scale)
  full.height = Math.round(crop.height * scale)
  draw(full, scale)
  full.toBlob((blob) => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob!)
    link.download = 'cropped.png'
    link.click()
    URL.revokeObjectURL(link.href)
  })
})

function open(url: string): void {
  photo.onload = () => {
    fit()
    turn(0)
    dial.style.transform = ''
    reset()
  }
  photo.src = url
}
/** As large as there is room for. */
function fit(): void {
  const room = $('#desk')
  const by = Math.min((room.clientWidth - 40) / photo.naturalWidth, (room.clientHeight - 40) / photo.naturalHeight)
  table.style.width = `${photo.naturalWidth * by}px`
  table.style.height = `${photo.naturalHeight * by}px`
}
let width = 0
new ResizeObserver(() => {
  if (!photo.naturalWidth || width === $('#desk').clientWidth) return
  width = $('#desk').clientWidth
  fit()
  turn(angle)
  reset()
}).observe($('#desk'))
open(`data:image/svg+xml,${encodeURIComponent(LAKE)}`)
