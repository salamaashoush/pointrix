// Maps screen pixels, which pointers report, to the local pixels a transform is written in.

import { listen } from './dom'
import type { Point } from './types'

export interface Placement extends Point {
  /** The rotation, scale and skew of the element's `transform`, kept when the position is rewritten. */
  rest: string
}

/** Split a computed `transform` into its translation and everything else. */
export function readPlacement(el: HTMLElement, out: Placement): Placement {
  const [, name, args] = /^(\w+)\((.+?)\)/.exec(getComputedStyle(el).transform) ?? []
  const n = args ? args.split(',').map(parseFloat) : []
  // Engines without layout echo an authored translate back instead of a matrix.
  const at = name === 'matrix' ? 4 : name === 'matrix3d' ? 12 : 0
  out.x = n[at] || 0
  out.y = n[at + 1] || 0
  n[at] = n[at + 1] = 0
  out.rest = at && n.join() !== '1,0,0,1,0,0' ? ` ${name}(${n})` : ''
  return out
}

export function writePlacement(el: HTMLElement, p: Placement): void {
  el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)${p.rest}`
}

/** The centre stays put when an element turns or scales, unlike its corners. */
function centre(el: HTMLElement): Point {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

/** Left and up: the other way could widen the page for a moment, which phones answer by zooming. */
const PROBE = -1000
const round = (n: number) => Math.round((n / PROBE) * 1e4) / 1e4

/**
 * The coordinate space an element moves in, for one interaction. It is
 * measured by nudging the element, so it covers whatever scales, rotates or
 * zooms it, in any ancestor.
 */
export class Space {
  scaleX = 1
  scaleY = 1
  _a = 1
  _b = 0
  _c = 0
  _d = 1
  _scrolled = { x: 0, y: 0 }
  _listener: AbortController | undefined

  /**
   * @param onScroll called when scrolling carried the element away from the pointer
   * @param travelled how far the element's centre has moved in its own space, by our doing
   */
  capture(el: HTMLElement, place: Placement, onScroll?: () => void, travelled?: () => Point): void {
    this.release()
    this._scrolled = { x: 0, y: 0 }
    const { x, y } = place
    const { transition } = el.style
    const probe = (dx: number, dy: number) => {
      place.x = x + dx
      place.y = y + dy
      writePlacement(el, place)
      return centre(el)
    }
    el.style.transition = 'none'
    const right = probe(PROBE, 0)
    const down = probe(0, PROBE)
    const start = probe(0, 0)
    el.style.transition = transition

    this._a = round(right.x - start.x)
    this._b = round(right.y - start.y)
    this._c = round(down.x - start.x)
    this._d = round(down.y - start.y)
    // Nothing moved: no layout, as in jsdom, or a parent scaled to nothing.
    if (this._a * this._d === this._b * this._c) {
      this._a = this._d = 1
      this._b = this._c = 0
    }
    this.scaleX = Math.hypot(this._a, this._b)
    this.scaleY = Math.hypot(this._c, this._d)

    if (!onScroll) return
    this.follow = () => {
      const now = centre(el)
      const own = travelled!()
      const scrolled = this._invert(start.x - now.x, start.y - now.y)
      scrolled.x += own.x
      scrolled.y += own.y
      const before = this._scrolled
      this._scrolled = scrolled
      // Ignore the noise of rounded rects, or an unrelated scroll would redraw us.
      if (Math.abs(scrolled.x - before.x) + Math.abs(scrolled.y - before.y) > 0.1) onScroll()
    }
    this._listener = listen(el.ownerDocument, { scroll: () => this.follow() }, { capture: true, passive: true })
  }

  /** See where scrolling has taken the element, without waiting for the scroll event. */
  follow(): void {}

  release(): void {
    this._listener?.abort()
  }

  _invert(dx: number, dy: number): Point {
    const { _a: a, _b: b, _c: c, _d: d } = this
    const det = a * d - b * c
    return { x: (d * dx - c * dy) / det, y: (a * dy - b * dx) / det }
  }

  /** Turn a pointer movement into local movement, including what scrolled underneath. */
  toLocal(dx: number, dy: number): Point {
    const p = this._invert(dx, dy)
    p.x += this._scrolled.x
    p.y += this._scrolled.y
    return p
  }
}
