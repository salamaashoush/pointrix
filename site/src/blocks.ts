// The demos of the building blocks. Each is about as short as the code beside it in the docs.
import {
  align,
  along,
  closestCenter,
  closestCorners,
  directionBiased,
  distribute,
  draggable,
  dropzone,
  group,
  guides,
  nativeDrop,
  pointerDistance,
  pointerFirst,
  resizable,
  rotatable,
  scene,
  selectable,
  snapGrid,
  solid,
  spring,
  stops,
  virtualSortable,
  when,
} from 'pointrix'
import { drawGuides } from './examples/lines'

const html = (root: HTMLElement, source: string) => {
  root.innerHTML = source
  return <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
}
const COLORS = ['red', 'cobalt', 'sky', 'pink', 'yellow']

function sheet(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage phone"><p class="place">A quiet beach<small>12 minutes on foot</small></p>
      <div class="drawer"><span class="pull" aria-label="Drawer"></span><b>Opening hours</b><ul><li>Kiosk, 9:00 to 19:00</li><li>Boats, 10:00 to 17:00</li><li>Lifeguard, 11:00 to 18:00</li><li>Sauna, 16:00 to 22:00</li></ul></div></div>`,
  )
  const drawer = $('.drawer')
  const it = draggable(drawer, {
    axis: 'y',
    handle: '.pull',
    modifiers: [stops({ y: [0, 150, 250] })],
  })
  it.setPosition(0, 150)
}

function curve(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage short track"><svg viewBox="0 0 400 260" aria-hidden="true"><path d="M30 200C90 20 150 20 200 130s110 110 170-70"/></svg>
      <div class="bead" role="slider" tabindex="0" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"></div><output></output></div>`,
  )
  const bead = $('.bead')
  const way = along({
    path: $<SVGPathElement>('path'),
    onProgress(p) {
      bead.ariaValueNow = String(Math.round(p * 100))
      $('output').textContent = `${Math.round(p * 100)}%`
    },
  })
  const it = draggable(bead, { modifiers: [way] })
  let at = 0.2
  const put = () =>
    way.place({ element: bead, getPosition: () => it.getPosition(), setPosition: (x, y) => it.setPosition(x, y) }, at)
  put()
  // The drawing scales with the page, so the bead goes back on the line.
  new ResizeObserver(() => {
    if (!it.interacting) put()
  }).observe($('.stage'))
  bead.addEventListener('pointerup', () => (at = Number(bead.ariaValueNow) / 100))
}

function maze(root: HTMLElement): void {
  const walls = [
    [0, 22, 62, 4],
    [38, 48, 62, 4],
    [0, 74, 62, 4],
    [80, 0, 3, 28],
    [18, 48, 3, 26],
  ]
  const $ = html(
    root,
    `<div class="stage short maze">${walls.map(([x, y, w, h]) => `<i style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')}<b class="finish"></b><div class="marble" aria-label="Marble"></div></div>`,
  )
  const stage = $('.stage')
  draggable($('.marble'), {
    bounds: 'parent',
    modifiers: [
      solid({
        obstacles: () => root.querySelectorAll('i'),
        onHit: (wall) => (wall as Element).animate({ background: ['var(--red)', 'var(--text)'] }, 350),
      }),
    ],
    onDragMove({ x, y }) {
      stage.classList.toggle('won', y > stage.clientHeight * 0.76 && x > stage.clientWidth * 0.62)
    },
  })
}

function zones(root: HTMLElement): void {
  const rules = { closestCenter, closestCorners, pointerDistance, pointerFirst, directionBiased }
  const $ = html(
    root,
    `<div class="stage short spots"><i></i><i></i><i></i><i></i><div class="cube">Drag me</div></div>
      <div class="choices" role="group" aria-label="Which zone gets it">${Object.keys(rules)
        .map((name) => `<button type="button" aria-pressed="${name === 'closestCenter'}">${name}</button>`)
        .join('')}</div>`,
  )
  const spots = Array.from(root.querySelectorAll('i'), (el) =>
    dropzone(el, { overlap: closestCenter, hoverClass: 'on', aria: false }),
  )
  draggable($('.cube'), { bounds: 'parent', droppable: true })
  const buttons = root.querySelectorAll('button')
  for (const button of buttons)
    button.addEventListener('click', () => {
      for (const b of buttons) b.ariaPressed = String(b === button)
      for (const spot of spots) spot.updateOptions({ overlap: rules[button.textContent as keyof typeof rules] })
    })
}

function trail(root: HTMLElement): void {
  const $ = html(root, `<div class="stage short"><div class="cube middle">Pull me</div></div>`)
  const cube = $('.cube')
  draggable(cube, { bounds: 'parent', modifiers: [spring({ stiffness: 220, damping: 11 })] })
}

function dial(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage short dials"><div class="dial-face" role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="10"></div><output>5</output></div>`,
  )
  const face = $('.dial-face')
  const show = (angle: number) => {
    const value = Math.round((angle + 135) / 27)
    face.ariaValueNow = $('output').textContent = String(value)
    face.style.setProperty('--turn', String((angle + 135) / 270))
  }
  rotatable(face, {
    handle: face,
    min: -135,
    max: 135,
    snap: 27,
    keyboard: { step: 27 },
    onRotateMove: (e) => show(e.angle),
  })
  show(0)
}

function panes(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage short panes"><div class="pane"><b>Letters</b><p>Drag the line between, or focus it and use the arrows.</p><span class="divider" aria-label="Width of the list"></span></div><div class="rest"><b>From Sam</b><p>The keys are under the second pot.</p></div></div>`,
  )
  resizable($('.pane'), { edges: { right: '.divider' }, minWidth: 120, maxWidth: 420 })
}

function together_(root: HTMLElement): void {
  const spots = [
    [12, 24],
    [34, 16],
    [30, 50],
    [58, 30],
    [70, 58],
  ]
  const $ = html(
    root,
    `<div class="stage short several">${spots.map(([x, y], i) => `<div class="tile" aria-label="Tile ${i + 1}" style="left:${x}%;top:${y}%;background:var(--${COLORS[i]})"></div>`).join('')}
      <div class="around">${['top left', 'top right', 'bottom right', 'bottom left'].map((c) => `<span class="grip ${c}" aria-label="${c}"></span>`).join('')}<span class="turner" aria-label="Turn"></span></div></div>
      <div class="choices"><button type="button" data-group="on">Group</button><button type="button" data-group="off">Ungroup</button><label><input type="checkbox"><span>Grid</span></label></div>`,
  )
  const tiles = [...root.querySelectorAll<HTMLElement>('.tile')]
  // They get a height of their own, as their shape follows from the width until then.
  for (const t of tiles) Object.assign(t.style, { width: `${t.offsetWidth}px`, height: `${t.offsetHeight}px` })
  // Which group a tile is in. A real app keeps this with its data.
  const groups = new Map<unknown, string>([
    [tiles[1], 'first'],
    [tiles[2], 'first'],
  ])
  const tilts = new Map<unknown, number>()
  let made = 0
  const selection = selectable($('.stage'), {
    items: '.tile',
    parent: (it) => groups.get(it),
    onSelect() {
      $<HTMLButtonElement>('[data-group=on]').disabled = selection.units.length < 2
      $<HTMLButtonElement>('[data-group=off]').disabled = !selection.units.some((u) => typeof u === 'string')
    },
  })
  const grid = $<HTMLInputElement>('[type=checkbox]')
  const snap = () => [when(() => grid.checked, snapGrid({ x: 20, y: 20 }))]
  group($('.around'), {
    selection,
    angle: (id) => tilts.get(id),
    onGroupEnd: ({ groups: turned }) => turned.forEach((g) => tilts.set(g.group, g.angle)),
    minItem: 24,
    drag: { modifiers: snap() },
    resize: {
      edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' },
      invert: 'reposition',
      aspectRatio: (e) => e.shiftKey && 'preserve',
      modifiers: snap(),
    },
    rotate: { handle: '.turner' },
  })
  grid.addEventListener('change', () => $('.stage').classList.toggle('ruled', grid.checked))
  $('[data-group=on]').addEventListener('click', () => {
    const id = `group ${++made}`
    for (const unit of selection.units) groups.set(unit, id)
    selection.refresh()
  })
  $('[data-group=off]').addEventListener('click', () => {
    for (const id of selection.units) for (const [it, up] of groups) if (up === id) groups.delete(it)
    selection.refresh()
  })
  selection.select(tiles.slice(1, 3))
}

function rows(root: HTMLElement): void {
  const COUNT = 10_000
  const HEIGHT = 52
  const $ = html(
    root,
    `<div class="stage window-of-rows" tabindex="-1"><div class="all" aria-label="Songs" style="height:${COUNT * HEIGHT}px"></div></div><output>10,000 rows, 12 in the page</output>`,
  )
  const view = $('.stage')
  const all = $('.all')
  const songs = Array.from({ length: COUNT }, (_, i) => i + 1)
  const made = new Map<number, HTMLElement>()
  const render = () => {
    const first = Math.max(0, Math.floor(view.scrollTop / HEIGHT) - 2)
    const last = Math.min(COUNT - 1, first + 11)
    for (const [i, el] of made) {
      if (i >= first && i <= last) continue
      el.remove()
      made.delete(i)
    }
    for (let i = first; i <= last; i++) {
      let el = made.get(i)
      if (!el) {
        el = document.createElement('div')
        el.className = 'song'
        el.dataset.index = String(i)
        el.style.transform = `translateY(${i * HEIGHT}px)`
        made.set(i, el)
        all.append(el)
      }
      el.textContent = `Song ${songs[i]}`
      el.style.setProperty('--c', `var(--${COLORS[songs[i] % COLORS.length]})`)
    }
  }
  render()
  view.addEventListener('scroll', render)
  virtualSortable(all, {
    count: COUNT,
    size: HEIGHT,
    onSortEnd({ oldIndex, newIndex }) {
      songs.splice(newIndex, 0, ...songs.splice(oldIndex, 1))
      render()
      $('output').textContent = `From ${oldIndex + 1} to ${newIndex + 1}`
    },
  })
}

function files(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage short basket"><div><b>Drop pictures here</b><p>or click, or paste. They stay on your computer.</p></div><ul></ul></div>`,
  )
  nativeDrop($('.basket'), {
    accept: 'image/*',
    maxSize: 20e6,
    activeClass: 'waiting',
    hoverClass: 'over',
    onDrop({ files: all, rejected }) {
      for (const file of all) {
        const image = new Image()
        image.alt = file.name
        image.src = URL.createObjectURL(file)
        image.onload = () => URL.revokeObjectURL(image.src)
        const li = document.createElement('li')
        li.append(image)
        $('ul').prepend(li)
      }
      $('b').textContent = rejected.length
        ? `${rejected[0].name} is not a picture`
        : `${$('ul').childElementCount} here`
    },
  })
}

/** Nothing here is an element but the canvas, and the frame that lies over it. */
function drawing(root: HTMLElement): void {
  const buttons = [
    ['left', 'Left'],
    ['center', 'Centre'],
    ['top', 'Top'],
    ['middle', 'Middle'],
    ['spread', 'Spread out'],
  ]
  const $ = html(
    root,
    `<div class="stage short drawn"><canvas aria-label="Shapes"></canvas>
      <div class="handles">${['n w', 'n e', 's e', 's w'].map((c) => `<span class="${c}" aria-label="Resize"></span>`).join('')}<span class="knob" aria-label="Turn"></span></div><div class="marks" id="lines" aria-hidden="true"></div></div>
      <div class="choices">${buttons.map(([value, text]) => `<button type="button" data-arrange="${value}">${text}</button>`).join('')}</div>`,
  )
  const canvas = $<HTMLCanvasElement>('canvas')
  const context = canvas.getContext('2d')!
  const shapes = [
    { name: 'Red box', round: false, color: '#ff4a1f', x: 60, y: 60, width: 110, height: 80, angle: 0 },
    { name: 'Blue disc', round: true, color: '#2b46ff', x: 230, y: 150, width: 90, height: 90, angle: 0 },
    { name: 'Yellow card', round: false, color: '#ffbe1a', x: 370, y: 90, width: 90, height: 130, angle: 12 },
    { name: 'Pink disc', round: true, color: '#ff93bd', x: 540, y: 50, width: 70, height: 70, angle: 0 },
  ]
  type Shape = (typeof shapes)[number]

  const draw = () => {
    const [w, h] = [canvas.clientWidth * devicePixelRatio, canvas.clientHeight * devicePixelRatio].map(Math.round)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, w, h)
    for (const s of shapes) {
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
      context.translate(s.x + s.width / 2, s.y + s.height / 2)
      context.rotate((s.angle * Math.PI) / 180)
      context.beginPath()
      if (s.round) context.ellipse(0, 0, s.width / 2, s.height / 2, 0, 0, 7)
      else context.roundRect(-s.width / 2, -s.height / 2, s.width, s.height, 14)
      context.fillStyle = s.color
      context.fill()
    }
  }
  const drawn = scene<Shape>(canvas, { objects: () => shapes, draw, label: (s) => s.name })
  const selection = selectable<Shape>($('.stage'), { items: drawn })
  const snap = () => guides({ targets: () => selection.others, onChange: drawGuides($('.marks')) })
  const frame = group<Shape>($('.handles'), {
    selection,
    minItem: 16,
    drag: { modifiers: [snap()] },
    resize: {
      edges: { top: '.n', right: '.e', bottom: '.s', left: '.w' },
      aspectRatio: (e) => e.shiftKey && 'preserve',
      fromPivot: (e) => e.altKey || 'across',
      modifiers: [snap()],
    },
    rotate: { handle: '.knob', snap: (e) => (e.shiftKey ? 15 : undefined) },
  })
  for (const button of root.querySelectorAll<HTMLElement>('[data-arrange]')) {
    const how = button.dataset.arrange!
    button.addEventListener('click', () => frame.arrange(how === 'spread' ? distribute('x') : align(how as 'left')))
  }
  selection.select(shapes.slice(0, 3))
  new ResizeObserver(() => drawn.redraw()).observe(canvas)
}

export const BLOCKS = {
  drawing,
  sheet,
  curve,
  maze,
  zones,
  trail,
  dial,
  panes,
  group: together_,
  rows,
  files,
}
