// The demos of the building blocks. Each is about as short as the code beside it in the docs.
import {
  along,
  draggable,
  group,
  nativeDrop,
  resizable,
  rotatable,
  selectable,
  solid,
  spring,
  stops,
  together,
  virtualSortable,
} from 'pointrix'
import type { Draggable } from 'pointrix'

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
        onHit: (wall) => wall.animate({ background: ['var(--red)', 'var(--text)'] }, 350),
      }),
    ],
    onDragMove({ x, y }) {
      stage.classList.toggle('won', y > stage.clientHeight * 0.76 && x > stage.clientWidth * 0.62)
    },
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
      <div class="around">${['top left', 'top right', 'bottom right', 'bottom left'].map((c) => `<span class="grip ${c}" aria-label="${c}"></span>`).join('')}<span class="turner" aria-label="Turn"></span></div></div>`,
  )
  const tiles = [...root.querySelectorAll<HTMLElement>('.tile')]
  // They get a height of their own, as their shape follows from the width until then.
  for (const t of tiles) Object.assign(t.style, { width: `${t.offsetWidth}px`, height: `${t.offsetHeight}px` })
  const selection = selectable($('.stage'), { items: '.tile', ignoreFrom: '.around', onSelect: () => frame.refresh() })
  const frame = group($('.around'), {
    items: () => selection.selected,
    drag: false,
    resize: {
      edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' },
      minWidth: 30,
      minHeight: 30,
      aspectRatio: (e) => e.shiftKey && 'preserve',
    },
    rotate: { handle: '.turner' },
  })
  const drags = new Map<HTMLElement, Draggable>()
  for (const el of tiles) {
    const others = () => selection.selected.filter((o) => o !== el).map((o) => drags.get(o)!)
    drags.set(el, draggable(el, { modifiers: [together(others)], onDragMove: () => frame.refresh() }))
  }
  selection.select(tiles.slice(1, 4))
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

export const BLOCKS = { sheet, curve, maze, trail, dial, panes, group: together_, rows, files }
