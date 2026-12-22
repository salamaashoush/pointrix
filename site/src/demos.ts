// The live demos, used by the front page and the docs alike.
import {
  draggable,
  dropzone,
  gesturable,
  lists,
  nextPaint,
  overlay,
  canvasDrag,
  resizable,
  rotatable,
  selectable,
  together,
  viewport,
  restrict,
  snapGrid,
  snapTargets,
  sortable,
} from 'pointrix'
import type { DragOptions, Draggable, Modifier } from 'pointrix'
import { BLOCKS } from './blocks'
import { copyButton, paint } from './code'

const html = (root: HTMLElement, source: string) => {
  root.innerHTML = source
  return <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
}
let ids = 0

function drag(root: HTMLElement): void {
  const id = `drag-${ids++}`
  const radio = (name: string, label: string, options: Array<[value: string, text: string]>) =>
    `<fieldset><legend>${label}</legend><div class="choices">${options
      .map(
        ([value, text], i) =>
          `<label><input type="radio" name="${id}-${name}" data-key="${name}" value="${value}"${i ? '' : ' checked'}><span>${text}</span></label>`,
      )
      .join('')}</div></fieldset>`
  const $ = html(
    root,
    `<div class="play">
      <div class="stage"><div class="cube">Drag me</div></div>
      <form class="options" aria-label="Options">
        ${radio('axis', 'Axis', [
          ['xy', 'Both'],
          ['x', 'Across'],
          ['y', 'Up and down'],
          ['auto', 'First one moved'],
        ])}
        ${radio('snap', 'Snap', [
          ['', 'None'],
          ['grid', 'Grid'],
          ['corners', 'Corners'],
        ])}
        <fieldset><legend>Also</legend><div class="choices">
          <label><input type="checkbox" data-key="momentum" checked><span>Momentum</span></label>
          <label><input type="checkbox" data-key="bounds" checked><span>Stay inside</span></label>
          <label><input type="checkbox" data-key="overlay"><span>Overlay</span></label>
        </div></fieldset>
      </form>
      <div class="live"><button type="button" class="copy">Copy</button><pre tabindex="0"></pre></div>
    </div>`,
  )
  const stage = $('.stage')
  const cube = $('.cube')
  const pre = $('pre')
  let block: Draggable | undefined
  let code = ''

  const update = () => {
    const at = block?.getPosition()
    block?.destroy()
    const read = (key: string) => {
      const on = root.querySelector<HTMLInputElement>(`[data-key="${key}"]:checked`)
      return on?.type === 'checkbox' ? 'on' : (on?.value ?? '')
    }
    const [axis, snap] = [read('axis') as NonNullable<DragOptions['axis']>, read('snap')]
    const options: DragOptions = { keyboard: { step: 20 } }
    const lines: string[] = []
    const imports = [`import { draggable } from 'pointrix/drag'`]
    if (axis !== 'xy') {
      options.axis = axis
      lines.push(`axis: '${axis}',`)
    }
    if (read('bounds')) {
      options.bounds = 'parent'
      lines.push(`bounds: 'parent',`)
    }
    if (read('momentum')) {
      options.momentum = true
      lines.push('momentum: true,')
    }
    const modifiers: Modifier[] = []
    if (snap === 'grid') {
      modifiers.push(snapGrid({ x: 40, y: 40 }))
      imports.push(`import { snapGrid } from 'pointrix/modifiers'`)
      lines.push('modifiers: [snapGrid({ x: 40, y: 40 })],')
    } else if (snap === 'corners') {
      const right = stage.clientWidth - cube.offsetWidth - cube.offsetLeft
      const bottom = stage.clientHeight - cube.offsetHeight - cube.offsetTop
      const [left, top] = [-cube.offsetLeft, -cube.offsetTop]
      const targets = [
        { x: left, y: top },
        { x: right, y: top },
        { x: left, y: bottom },
        { x: right, y: bottom },
      ]
      modifiers.push(snapTargets({ targets, range: 90 }))
      imports.push(`import { snapTargets } from 'pointrix/modifiers'`)
      lines.push('modifiers: [snapTargets({ targets: corners, range: 90 })],')
    }
    if (modifiers.length) options.modifiers = modifiers
    if (read('overlay')) {
      options.overlay = overlay()
      options.dragClass = 'ghost'
      imports.push(`import { overlay } from 'pointrix/overlay'`)
      lines.push(`overlay: overlay(),`, `dragClass: 'ghost',`)
    }
    stage.dataset.snap = snap
    block = draggable(cube, options)
    if (at) block.setPosition(at.x, at.y)
    code = `${imports.join('\n')}\n\ndraggable('#block'${lines.length ? `, {\n${lines.map((l) => `  ${l}`).join('\n')}\n}` : ''})\n`
    paint(pre, code)
  }
  $('form').addEventListener('change', update)
  copyButton($('.copy'), () => code)
  new ResizeObserver(() => {
    block?.setPosition(0, 0)
    update()
  }).observe(stage)
}

function board(root: HTMLElement): void {
  const columns: Array<[string, string[]]> = [
    ['To do', ['Water the plants', 'Fix the kitchen tap', 'Book the ferry']],
    ['Doing', ['Paint the fence']],
    ['Done', ['Call the bike shop', 'Return the ladder']],
  ]
  const card = (text: string) => `<li class="card">${text}</li>`
  const $ = html(
    root,
    `<div class="board">
      ${columns
        .map(
          ([title, cards], i) =>
            `<section><p class="title">${title} <span class="count"></span></p><ul aria-label="${title}" data-list="${i}">${cards.map(card).join('')}</ul></section>`,
        )
        .join('')}
      <div class="tools">
        <div class="card new" aria-label="New card">New card</div>
        <div class="bin" role="img" aria-label="Bin"><svg viewBox="0 0 64 72" aria-hidden="true"><g class="flap"><rect x="6" y="14" width="52" height="7" rx="3.500"/><rect x="24" y="7" width="16" height="9" rx="3"/></g><path d="M11 27h42l-3.200 36a6 6 0 0 1-6 5.500H20.200a6 6 0 0 1-6-5.500z"/></svg></div>
      </div>
    </div>`,
  )
  const count = () => {
    for (const section of root.querySelectorAll('section'))
      section.querySelector('.count')!.textContent = String(
        section.querySelectorAll('ul > .card:not(.pointrix-overlay)').length,
      )
  }
  const lifted = overlay({ className: 'lifted' })
  for (const list of root.querySelectorAll('ul')) {
    sortable(list, {
      group: `board-${ids}`,
      droppable: true,
      overlay: lifted,
      dragClass: 'ghost',
      onSortEnd: count,
      onAdd: ({ item, source }) => {
        if (!source) return
        item.classList.remove('new')
        item.removeAttribute('aria-label')
        item.textContent = 'Something new'
      },
    })
  }
  draggable($('.new'), { into: lists(`board-${ids++}`), overlay: lifted, dragClass: 'ghost' })
  dropzone($('.bin'), {
    hoverClass: 'open',
    onDrop: ({ draggable: item }) => {
      item.remove()
      count()
    },
  })
  count()
}

function resize(root: HTMLElement): void {
  const sides = ['top', 'right', 'bottom', 'left'] as const
  const grips = ['top left', 'top right', 'bottom right', 'bottom left', ...sides]
  const name = `from-${ids++}`
  const $ = html(
    root,
    `<div class="turning"><div class="stage"><div class="sheet">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 0 100 38 50 100 0 38z" fill="var(--yellow)"/><path d="M50 0 100 38H50z" fill="var(--red)"/><path d="M50 100 0 38h50z" fill="var(--pink)"/></svg>
      ${grips.map((g) => `<span class="grip ${g}" aria-label="${g[0].toUpperCase()}${g.slice(1)}"></span>`).join('')}
      <span class="turner" aria-label="Turn"></span><span class="pivot" aria-label="Pivot"></span>
    </div></div>
    <div class="dial"><fieldset><legend>When resizing, keep</legend><div class="choices">
      <label><input type="radio" name="${name}" checked><span>The other side</span></label>
      <label><input type="radio" name="${name}" value="pivot"><span>The pivot</span></label>
      <label><input type="checkbox"><span>Proportions</span></label>
    </div></fieldset><output></output></div></div>`,
  )
  const sheet = $('.sheet')
  const turn = rotatable(sheet, {
    handle: '.turner',
    pivotHandle: '.pivot',
    snap: (e) => (e.shiftKey ? 15 : undefined),
    onRotateMove: () => say(),
    onRotateEnd: () => say(),
    onPivotMove: () => say(),
    onPivotEnd: () => say(),
  })
  const say = () => {
    const { x, y } = turn.getPivot()
    $('output').textContent =
      `${Math.round(turn.getAngle())}°, ${sheet.offsetWidth} × ${sheet.offsetHeight}, pivot ${Math.round(x * 100)}% ${Math.round(y * 100)}%`
  }
  turn.setAngle(-18)
  say()
  $('.pivot').addEventListener('dblclick', () => {
    turn.setPivot(0.5, 0.5)
    say()
  })
  resizable(sheet, {
    edges: { top: '.top', right: '.right', bottom: '.bottom', left: '.left' },
    aspectRatio: (e) => (e.shiftKey || $<HTMLInputElement>('[type=checkbox]').checked) && 'preserve',
    fromPivot: (e) => e.altKey || $<HTMLInputElement>('[value=pivot]').checked || 'across',
    minWidth: 70,
    minHeight: 70,
    maxWidth: 300,
    maxHeight: 280,
    onResizeMove: say,
    onResizeEnd: say,
  })
}

const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><path fill="#7cc7ff" d="M0 0h300v300H0z"/><circle cx="222" cy="72" r="38" fill="#ffcb1f"/><path fill="#fff" d="M34 78a20 20 0 0 1 32-16 26 26 0 0 1 48 8 17 17 0 0 1 2 34H50a24 24 0 0 1-16-26z"/><path fill="#1f8f6a" d="M0 190q70-70 150-18t150-22v150H0z"/><path fill="#2340ff" d="M0 236h300v64H0z"/><path fill="#1427b8" d="M0 268h300v32H0z"/><path fill="#ff4b2b" d="M62 132 104 96l42 36z"/><path fill="#fff" d="M70 132h68v52H70z"/><path fill="#111" d="M94 152h20v32H94z"/><path fill="#fff" d="M212 142v80h-52z"/><path fill="#ffb3cf" d="M220 154v68h40z"/><path fill="#111" d="M150 230h122l-20 28h-84z"/></svg>`

function puzzle(root: HTMLElement): void {
  const mixed = [4, 0, 8, 3, 7, 5, 2, 1, 6]
  const $ = html(
    root,
    `<div class="puzzle"><ol aria-label="Picture tiles" style="--scene: url(&quot;data:image/svg+xml,${encodeURIComponent(SCENE).replace(/'/g, '%27')}&quot;)">${mixed
      .map(
        (n) =>
          `<li data-n="${n}" aria-label="Tile ${n + 1}" style="background-position:${(n % 3) * 50}% ${Math.floor(n / 3) * 50}%"></li>`,
      )
      .join('')}</ol><p role="status">Five swaps are enough.</p></div>`,
  )
  let swaps = 0
  sortable($('ol'), {
    axis: 'xy',
    swap: true,
    onSortEnd: ({ items, oldIndex, newIndex }) => {
      if (oldIndex === newIndex) return
      swaps++
      const done = items.every((el, i) => el.dataset.n === String(i))
      root.firstElementChild!.classList.toggle('done', done)
      $('[role=status]').textContent = done
        ? `There it is, in ${swaps} swaps.`
        : `${swaps} ${swaps === 1 ? 'swap' : 'swaps'} so far.`
    },
  })
}

function gesture(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="deck"><div class="record" role="img" aria-label="A record"><div class="disc"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" fill="var(--disc)"/><g fill="none" stroke="var(--groove)" stroke-width="1.500"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="76"/><circle cx="100" cy="100" r="64"/><circle cx="100" cy="100" r="52"/></g><path d="M100 100 60 12a96 96 0 0 1 34-9z" fill="var(--groove)"/><circle cx="100" cy="100" r="36" fill="var(--red)"/><path d="M100 64a36 36 0 0 1 36 36h-36z" fill="var(--yellow)"/><circle cx="100" cy="100" r="6" fill="var(--stage)"/></svg></div></div><output>1.00×, 0°</output></div>`,
  )
  const disc = $('.disc')
  let scale = 1
  let angle = 0
  const show = () => {
    disc.style.transform = `rotate(${angle}deg) scale(${scale})`
    $('output').textContent = `${scale.toFixed(2)}×, ${Math.round(angle)}°`
  }
  gesturable($('.record'), {
    trackpad: true,
    // One finger still scrolls the page.
    touchAction: 'pan-y',
    onGestureMove: (e) => {
      const before = e.scale - e.deltaScale
      scale = Math.max(0.5, Math.min(1.6, scale * (before > 0 ? e.scale / before : 1)))
      angle += e.deltaAngle
      show()
    },
  })
}

function tasks(root: HTMLElement): void {
  const all = ['Pack the tent', 'Charge the lamp', 'Buy matches', 'Fill the bottles', 'Find the map']
  const $ = html(
    root,
    `<ul class="tasks" aria-label="Tasks">${all.map((t) => `<li class="card" data-id="${t.split(' ').at(-1)}">${t}</li>`).join('')}</ul><output></output>`,
  )
  const save = (order: readonly unknown[]) => ($('output').textContent = `save(['${order.join("', '")}'])`)
  sortable($('ul'), {
    id: (el) => el.dataset.id!,
    dragClass: 'lifted',
    onSortEnd: ({ order }) => save(order!),
  })
  save(all.map((t) => t.split(' ').at(-1)))
}

function swipe(root: HTMLElement): void {
  const rows = ['Milk', 'Bread', 'Apples', 'Coffee']
  html(
    root,
    `<ul class="rows" aria-label="Shopping">${rows.map((r) => `<li><div class="row">${r}</div></li>`).join('')}</ul>`,
  )
  sortable(root.querySelector('ul')!, { modifiers: [restrict({ bounds: 'parent' })] })
  for (const row of root.querySelectorAll<HTMLElement>('.row')) {
    const it = draggable(row, {
      startAxis: 'x',
      axis: 'x',
      // The list has the keys, and a finger may scroll.
      aria: false,
      touchAction: 'pan-y',
      onDragEnd: ({ totalX, cancelled }) => {
        if (!cancelled && Math.abs(totalX) > 90) row.classList.toggle('done')
        const { x } = it.getPosition()
        it.setPosition(0, 0)
        row.animate({ translate: [`${x}px 0`, '0 0'] }, { duration: 220, easing: 'ease-out' })
      },
    })
  }
}

function rotate(root: HTMLElement): void {
  const $ = html(
    root,
    `<div class="stage short"><div class="cube middle"><span class="knob" aria-label="Turn"></span><b>Turn me</b><span class="pivot" aria-label="Pivot"></span></div></div>`,
  )
  const cube = $('.cube')
  rotatable(cube, {
    handle: '.knob',
    pivotHandle: '.pivot',
    snap: (e) => (e.shiftKey ? 15 : undefined),
    onRotateMove: ({ angle }) => ($('b').textContent = `${Math.round(angle)}°`),
  })
  draggable(cube, { bounds: 'parent' })
}

function select(root: HTMLElement): void {
  const shades = ['red', 'cobalt', 'sky', 'pink', 'yellow']
  html(
    root,
    `<div class="stage short">${shades.map((c, i) => `<div class="tile" aria-label="Tile ${i + 1}" style="left:${8 + i * 18}%;top:${i % 2 ? 52 : 20}%;background:var(--${c})"></div>`).join('')}</div>`,
  )
  const selection = selectable(root.querySelector<HTMLElement>('.stage')!, { items: '.tile' })
  const drags = new Map<HTMLElement, Draggable>()
  for (const el of root.querySelectorAll<HTMLElement>('.tile')) {
    const others = () => selection.selected.filter((o) => o !== el).map((o) => drags.get(o)!)
    drags.set(el, draggable(el, { modifiers: [together(others)] }))
  }
}

function pan(root: HTMLElement): void {
  html(
    root,
    `<div class="stage short view"><div class="board-in-view">${['Pan', 'Zoom', 'Drag me'].map((t, i) => `<div class="cube" style="left:${60 + i * 190}px;top:${80 + (i % 2) * 70}px">${t}</div>`).join('')}</div></div>`,
  )
  const stage = root.querySelector<HTMLElement>('.stage')!
  viewport(stage, { content: '.board-in-view', pan: 'drag', min: 0.4, max: 3 })
  draggable(stage.querySelector<HTMLElement>('.cube:last-child')!)
}

function circles(root: HTMLElement): void {
  html(root, `<canvas class="stage short" aria-label="Circles"></canvas>`)
  const canvas = root.querySelector('canvas')!
  const context = canvas.getContext('2d')!
  const all = ['#ff4b2b', '#2340ff', '#ffcb1f', '#7cc7ff', '#ffb3cf'].map((color, i) => ({
    color,
    x: 90 + i * 110,
    y: 110 + (i % 2) * 90,
    radius: 34 + (i % 3) * 9,
  }))
  const draw = () => {
    const [w, h] = [canvas.clientWidth * devicePixelRatio, canvas.clientHeight * devicePixelRatio].map(Math.round)
    // A new size makes a new buffer, which is not for every frame.
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, w, h)
    context.scale(devicePixelRatio, devicePixelRatio)
    for (const c of all) {
      context.beginPath()
      context.arc(c.x, c.y, c.radius, 0, 7)
      context.fillStyle = c.color
      context.fill()
    }
  }
  canvasDrag(canvas, {
    momentum: true,
    touchAction: 'pan-y',
    pick: ({ x, y }) => [...all].reverse().find((c) => Math.hypot(c.x - x, c.y - y) < c.radius),
    place: ({ x, y }, c) => {
      c.x = Math.max(c.radius, Math.min(canvas.clientWidth - c.radius, x))
      c.y = Math.max(c.radius, Math.min(canvas.clientHeight - c.radius, y))
      nextPaint(draw)
    },
  })
  new ResizeObserver(draw).observe(canvas)
}

const DEMOS: Record<string, (root: HTMLElement) => void> = {
  drag,
  board,
  resize,
  puzzle,
  gesture,
  swipe,
  tasks,
  rotate,
  select,
  viewport: pan,
  canvas: circles,
  ...BLOCKS,
}

export function mountDemos(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-demo]')) DEMOS[root.dataset.demo!](root)
}
