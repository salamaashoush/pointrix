// The toy at the top of the page. Every piece is a draggable, and every hole a drop zone.
import { announce, draggable, dropzone, prefersReducedMotion } from 'pointrix'
import type { Draggable } from 'pointrix'
import { SHAPES, block } from './shapes'
import type { Shape } from './shapes'

export function sorter(hero: HTMLElement): void {
  const box = hero.querySelector<HTMLElement>('#box')!
  const hint = hero.querySelector<HTMLElement>('#hint')!
  const names = Object.keys(SHAPES) as Shape[]

  box.innerHTML = `<div class="lid">${names
    .map(
      (n) =>
        `<div class="hole ${n}" data-shape="${n}" role="img" aria-label="${n} hole"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="dark" d="${SHAPES[n].path}"/><path class="fill" d="${SHAPES[n].path}" fill="var(--${SHAPES[n].color})"/></svg></div>`,
    )
    .join('')}</div>`

  const pieces = new Map<Shape, { el: HTMLElement; drag: Draggable }>()
  const left = () => [...pieces.values()].filter(({ el }) => !el.hidden)

  /** A jump back to where a piece belongs. */
  const home = ({ el, drag }: { el: HTMLElement; drag: Draggable }, delay = 0) => {
    const { x, y } = drag.getPosition()
    drag.setPosition(0, 0)
    if (prefersReducedMotion()) return
    const high = Math.min(y, 0) - 90
    el.animate(
      { translate: [`${x}px ${y}px`, `${x / 2}px ${high}px`, '0px 0px'], rotate: ['0deg', '-14deg', '0deg'] },
      { duration: 520, delay, easing: 'cubic-bezier(.3, 0, .3, 1)', fill: 'backwards' },
    )
  }

  /** Whether the centre of a piece is over something. */
  const lies = (el: HTMLElement, over: HTMLElement) => {
    const a = el.getBoundingClientRect()
    const b = over.getBoundingClientRect()
    const x = a.x + a.width / 2
    const y = a.y + a.height / 2
    return x > b.left && x < b.right && y > b.top && y < b.bottom
  }

  const put = (shape: Shape) => {
    const { el, drag } = pieces.get(shape)!
    const focused = document.activeElement === el
    box.querySelector(`.${shape}`)!.classList.add('full')
    el.hidden = true
    drag.setPosition(0, 0)
    const next = left()[0]
    if (focused) next?.el.focus({ preventScroll: true })
    count()
    if (!next) announce('All shapes are in the box')
  }

  const count = () => {
    const n = left().length
    if (!n) {
      hint.innerHTML = 'All in. <button type="button" class="button small">Tip it out</button>'
      hint.querySelector('button')!.addEventListener('click', tip)
    } else if (n < names.length) hint.textContent = `${names.length - n} in, ${n} to go.`
  }

  function tip(): void {
    box.classList.add('tipping')
    setTimeout(() => box.classList.remove('tipping'), 500)
    let i = 0
    for (const [shape, piece] of pieces) {
      box.querySelector(`.${shape}`)!.classList.remove('full')
      const hole = box.querySelector(`.${shape}`)!.getBoundingClientRect()
      piece.el.hidden = false
      const at = piece.el.getBoundingClientRect()
      const { x, y } = piece.drag.getPosition()
      piece.drag.setPosition(x + hole.x - at.x, y + hole.y - at.y)
      home(piece, i++ * 70)
    }
    hint.textContent = 'Put the shapes in the box, or throw them.'
    pieces.get('circle')!.el.focus({ preventScroll: true })
  }

  for (const shape of names) {
    const hole = box.querySelector<HTMLElement>(`.${shape}`)!
    dropzone(hole, {
      accept: (_, data) => data === shape,
      overlap: 'center',
      hoverClass: 'over',
      onDrop: () => put(shape),
    })

    const el = document.createElement('div')
    el.className = `piece ${shape}`
    el.ariaLabel = SHAPES[shape].name
    el.innerHTML = block(shape)
    hero.append(el)
    const drag = draggable(el, {
      bounds: 'parent',
      momentum: { friction: 0.08 },
      droppable: true,
      data: shape,
      dragClass: 'held',
      keyboard: { step: 24 },
      onDragSettle: () => {
        if (el.hidden) return
        // One that was thrown comes to rest without a drop.
        if (lies(el, hole)) put(shape)
        // In the wrong place it would hide the holes.
        else if (lies(el, box)) home(pieces.get(shape)!)
      },
    })
    pieces.set(shape, { el, drag })
  }

  // Narrower than before, a piece could be outside.
  new ResizeObserver(() => {
    for (const { el, drag } of left()) {
      const a = el.getBoundingClientRect()
      const b = hero.getBoundingClientRect()
      if (a.left < b.left || a.right > b.right || a.bottom > b.bottom) drag.setPosition(0, 0)
    }
  }).observe(hero)
}
