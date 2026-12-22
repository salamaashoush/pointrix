// Maps screen pixels, which pointers report, to the local pixels a transform is written in.

import { listen } from './dom'
import type { Point } from './types'

export interface Placement extends Point {
  /** The rotation, scale and skew of the element's `transform`, kept when the position is rewritten. */
  rest: string
}

function computedTransform(el: HTMLElement): string {
  const { transform } = getComputedStyle(el)
  const list = (el as unknown as SVGGraphicsElement).transform?.baseVal
  if (transform !== 'none' || !list) return transform
  // Safari leaves the `transform` attribute of SVG elements out of the computed style.
  let m = new DOMMatrix()
  for (let i = 0; i < list.numberOfItems; i++) m = m.multiply(DOMMatrix.fromMatrix(list.getItem(i).matrix))
  return `${m}`
}

/**
 * What writePlacement wrote needs no rounding trip through a matrix, which cannot tell a
 * translation from a perspective and which Firefox multiplies by CSS zoom.
 */
export function readWritten(el: HTMLElement, out: Placement): boolean {
  const own = /^translate3d\((\S+)px, (\S+)px, 0(?:px)?\)(.*)/.exec(el.style.transform)
  if (!own) return false
  out.x = +own[1]
  out.y = +own[2]
  out.rest = own[3]
  return true
}

/** Split the element's `transform` into its translation and everything else. */
export function readPlacement(el: HTMLElement, out: Placement): Placement {
  if (!el.getAnimations?.().length && readWritten(el, out)) return out
  const [, name, args] = /^(\w+)\((.+?)\)/.exec(computedTransform(el)) ?? []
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

/**
 * Read the position and the angle of an element. `out.rest` is what follows the angle in `transform`.
 * `outer` says that some of the angle comes from the `rotate` property, which has to go once this is written.
 */
export function readAngle(el: HTMLElement, out: Placement): { angle: number; outer: boolean } {
  readPlacement(el, out)
  const own = /^ rotate\((\S+)deg\)(.*)/.exec(out.rest)
  let angle = 0
  if (own) {
    angle = +own[1]
    out.rest = own[2]
  } else if (out.rest && globalThis.DOMMatrix) {
    const m = new DOMMatrix(out.rest)
    const mirrored = m.a * m.d < m.b * m.c
    angle = (Math.atan2(mirrored ? -m.c : m.b, mirrored ? m.d : m.a) * 180) / Math.PI
    const rest = new DOMMatrix().rotate(-angle).multiply(m)
    const { a, b, c, d } = rest
    out.rest = [a - 1, b, c, d - 1].some((n) => Math.abs(n) > 1e-5) ? ` ${rest}` : ''
  }
  const { rotate, scale } = getComputedStyle(el)
  const outer = /^\S+deg$/.test(rotate) && !/ /.test(scale) ? parseFloat(rotate) : 0
  if (outer && globalThis.DOMMatrix) Object.assign(out, turned(new DOMMatrix(`rotate(${outer}deg)`), out.x, out.y))
  return { angle: angle + outer, outer: !!outer }
}

/** The centre stays put when an element turns or scales, unlike its corners. */
function centre(el: HTMLElement): Point {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

const set = (value: string, css: (v: string) => string) => (value && value !== 'none' ? css(value) : '')

/** An angle, or one with an axis before it: `45deg`, `x 45deg` or `0 1 1 45deg`. */
function rotation(rotate: string): string {
  const parts = rotate.split(' ')
  return `rotate${parts[3] ? `3d(${parts}` : parts[1] ? parts.join('(') : `(${rotate}`})`
}

/** What the element's own styles turn, apart from its position: around its `transform`, and inside it. */
export interface Turn {
  /** Undoes the `rotate` and `scale` properties, which the position is inside of. */
  undo: DOMMatrix
  /** The rotation, scale and skew that come after the position in `transform`. */
  rest: DOMMatrix
  /** `transform-origin`, as shares of the size. */
  origin: Point
}

const SIDES = {
  width: ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'],
  height: ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'],
} as const

/** What padding and borders add to the `width` and `height` in the styles of an element. */
export function extraOf(style: CSSStyleDeclaration): Point {
  if (style.boxSizing === 'border-box') return { x: 0, y: 0 }
  const sum = (side: 'width' | 'height') => SIDES[side].reduce((n, name) => n + (parseFloat(style[name]) || 0), 0)
  return { x: sum('width'), y: sum('height') }
}

/** The size of the element in its own pixels, with their fractions, which `offsetWidth` rounds off. */
export function sizeOf(el: HTMLElement, style = getComputedStyle(el)): Point {
  const extra = extraOf(style)
  // Inline elements and engines without layout have no computed size.
  return {
    x: parseFloat(style.width) + extra.x || el.offsetWidth || 0,
    y: parseFloat(style.height) + extra.y || el.offsetHeight || 0,
  }
}

/** `transform-origin`, as shares of the size. */
export function originOf(el: HTMLElement): Point {
  const [x, y] = (getComputedStyle(el).transformOrigin || '').split(' ').map(parseFloat)
  const size = sizeOf(el)
  const share = (at: number, of: number) => (Number.isFinite(at / of) ? at / of : 0.5)
  return { x: share(x, size.x), y: share(y, size.y) }
}

export function turnOf(el: HTMLElement, rest: string): Turn | null {
  if (!globalThis.DOMMatrix) return null
  const { rotate, scale } = getComputedStyle(el)
  const around = set(rotate, rotation) + set(scale, (v) => ` scale(${v.split(' ', 2)})`)
  if (!around && !rest) return null
  return {
    undo: new DOMMatrix(around).inverse(),
    rest: new DOMMatrix(rest),
    origin: originOf(el),
  }
}

export const turned = ({ a, b, c, d }: DOMMatrix, x: number, y: number): Point => ({
  x: a * x + c * y,
  y: b * x + d * y,
})

/** How much CSS zoom applies to an element. Safari and Chrome had zoom for years before they had the property. */
export function zoomOf(el: Element): number {
  let zoomed = (el as { currentCSSZoom?: number }).currentCSSZoom
  if (zoomed) return zoomed
  zoomed = 1
  for (
    let p: Element | null = el;
    p;
    p = p.assignedSlot ?? p.parentElement ?? ((p.getRootNode() as ShadowRoot).host || null)
  )
    zoomed *= +getComputedStyle(p).zoom || 1
  return zoomed
}

/** Whatever scales, rotates or zooms the pixels of the element's `transform`, in any ancestor. */
export function toScreen(el: Element): DOMMatrix {
  let m = new DOMMatrix()
  for (let node: Element | undefined = el; node;) {
    if (node !== el && 'getScreenCTM' in node)
      return DOMMatrix.fromMatrix((node as SVGGraphicsElement).getScreenCTM()!).multiply(m)
    const { display, rotate, scale, transform } = getComputedStyle(node)
    // These have no box of their own to transform.
    if (display !== 'inline' && display !== 'contents')
      m = new DOMMatrix(
        set(rotate, rotation) +
          set(scale, (v) => ` scale(${v.split(' ', 2)})`) +
          (node === el ? '' : set(transform, (v) => ` ${v}`)),
      ).multiply(m)
    // What transforms the ancestors does not reach the top layer.
    // `:is()` forgives engines that do not know one of these.
    if (node.matches(':is(:modal, :popover-open, :fullscreen)')) break
    node = node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as ShadowRoot).host
  }
  return m.scale(zoomOf(el))
}

/**
 * Keep the page's own transitions from trailing behind the pointer. Returns
 * what gives them back.
 */
export function steady(el: HTMLElement): () => void {
  const { style } = el
  const { transitionProperty } = style
  // Swapped for a name that matches nothing, so the other transitions keep their durations.
  const now = getComputedStyle(el).transitionProperty ?? ''
  style.transitionProperty = now.replace(/\b(all|transform|width|height)\b/g, '--still')
  return () => {
    // Without this, the last movement would still turn into a transition.
    void getComputedStyle(el).transform
    style.transitionProperty = transitionProperty
  }
}

/** How far everything the element scrolls with has scrolled. */
export function scrolledBy(el: HTMLElement): Point {
  const sum = { x: 0, y: 0 }
  for (let p: HTMLElement | null = el; p && getComputedStyle(p).position !== 'fixed';) {
    p = p.parentElement
    sum.x += p?.scrollLeft ?? 0
    sum.y += p?.scrollTop ?? 0
  }
  return sum
}

/**
 * The coordinate space an element moves in, for one interaction. Read from
 * styles, because nudging the element to measure it can scroll or widen the page.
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
  /** Snapping scrollers, with the inline style to give back. */
  _snapping: Array<[HTMLElement, string]> = []
  _unsteady: (() => void) | undefined

  /**
   * @param onScroll called when scrolling carried the element away from the pointer
   * @param travelled how far the element's centre has moved in its own space, by our doing.
   *   Null when something else shows the movement, and the element is not to be touched.
   */
  capture(el: HTMLElement, place: Placement, onScroll?: () => void, travelled?: (() => Point) | null): void {
    this.release()
    this._scrolled = { x: 0, y: 0 }
    if (travelled !== null) {
      this._unsteady = steady(el)
      // Caught in a transition of its own, the element stays where it is on screen.
      writePlacement(el, place)
    }
    // One snapped to the element scrolls after it when it moves, and so holds it in place.
    for (let p = el.parentElement; p; p = p.parentElement) {
      if ((getComputedStyle(p).scrollSnapType || 'none') === 'none') continue
      this._snapping.push([p, p.style.scrollSnapType])
      p.style.scrollSnapType = 'none'
    }
    // Engines without layout have no matrices either.
    const m = globalThis.DOMMatrix && toScreen(el)
    this._a = m?.a ?? 1
    this._b = m?.b ?? 0
    this._c = m?.c ?? 0
    this._d = m?.d ?? 1
    // A parent scaled to nothing.
    if (this._a * this._d === this._b * this._c) {
      this._a = this._d = 1
      this._b = this._c = 0
    }
    this.scaleX = Math.hypot(this._a, this._b)
    this.scaleY = Math.hypot(this._c, this._d)

    if (!onScroll) return
    const start = travelled ? centre(el) : scrolledBy(el)
    this.follow = () => {
      let scrolled: Point
      if (travelled) {
        const now = centre(el)
        const own = travelled()
        scrolled = this._invert(start.x - now.x, start.y - now.y)
        scrolled.x += own.x
        scrolled.y += own.y
      } else {
        scrolled = scrolledBy(el)
        scrolled.x -= start.x
        scrolled.y -= start.y
      }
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
    for (const [p, type] of this._snapping) p.style.scrollSnapType = type
    this._snapping.length = 0
    this._unsteady?.()
    this._unsteady = undefined
  }

  _invert(dx: number, dy: number): Point {
    const { _a: a, _b: b, _c: c, _d: d } = this
    const det = a * d - b * c
    return { x: (d * dx - c * dy) / det, y: (a * dy - b * dx) / det }
  }

  /** Turn local movement into what is seen of it on screen, where scrolling hides its share. */
  toScreen(dx: number, dy: number): Point {
    const x = dx - this._scrolled.x
    const y = dy - this._scrolled.y
    return { x: this._a * x + this._c * y, y: this._b * x + this._d * y }
  }

  /** What turns and scales the element's own pixels, as CSS. */
  get turn(): string {
    return ` matrix(${this._a},${this._b},${this._c},${this._d},0,0)`
  }

  /** Turn a pointer movement into local movement, including what scrolled underneath. */
  toLocal(dx: number, dy: number): Point {
    const p = this._invert(dx, dy)
    p.x += this._scrolled.x
    p.y += this._scrolled.y
    return p
  }
}
