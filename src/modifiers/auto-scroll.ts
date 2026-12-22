import type { Modifier, ModifierContext, Point } from '../types'

export interface AutoScrollOptions {
  /**
   * What to scroll. Default: whatever is under the pointer, the scrollable
   * ancestors of the element and the page, innermost first.
   */
  container?: HTMLElement | Window
  /** Top speed, in pixels per 60 Hz frame (default 10). */
  speed?: number
  /** Distance from an edge at which scrolling starts (default 50). */
  margin?: number
  /** How soon top speed is reached on the way to the edge. 1 is only at the edge (default 5). */
  acceleration?: number
}

const FRAME = 1000 / 60
/** How often to look for a scroller under the pointer, in ms. Looking costs a layout. */
const LOOK = 100

interface Target {
  el: Element
  /** How far it scrolled before the dragged element could make it longer. */
  endX: number
  endY: number
}

const targetOf = (el: Element): Target => ({
  el,
  endX: el.scrollWidth - el.clientWidth,
  endY: el.scrollHeight - el.clientHeight,
})

/** Scrolls while the pointer is near an edge, and keeps going when it is held still there. */
export class AutoScrollModifier implements Modifier {
  public name = 'auto-scroll'
  _options: Required<Omit<AutoScrollOptions, 'container'>> & { container: HTMLElement | null }
  _frame = 0
  _last = 0
  _pointer: Point = { x: 0, y: 0 }
  /** Parts of a pixel that browsers rounded off. */
  _rest: Point = { x: 0, y: 0 }
  _targets: Target[] | null = null
  /** Scrollers under the pointer that the element is not in. */
  _others: Target[] = []
  _looked = 0
  _next: ReturnType<typeof setTimeout> | undefined
  _element: Element | null = null
  _onScroll: (() => void) | undefined
  /** Gives scrollers back the styles that would work against us. */
  _held = new Map<Element, () => void>()

  constructor(options: AutoScrollOptions = {}) {
    const { container, speed = 10, margin = 50, acceleration = 5 } = options
    this._options = { container: container && 'nodeType' in container ? container : null, speed, margin, acceleration }
  }

  onStart(context: ModifierContext): void {
    this._stop()
    this._others = []
    this._looked = 0
    this._targets = this._findTargets(context.element)
  }

  modify(context: ModifierContext): void {
    if (context.pointer === null) return
    this._targets ??= this._findTargets(context.element)
    this._onScroll = context.onScroll
    this._pointer.x = context.pointer?.x ?? context.position.x + context.delta.x
    this._pointer.y = context.pointer?.y ?? context.position.y + context.delta.y
    this._look(context)
    this._run()
  }

  _run(): void {
    if (this._frame) return
    this._last = performance.now()
    if (this._scroll(1)) this._frame = requestAnimationFrame(this._tick)
  }

  onEnd(): void {
    this._stop()
    this._targets = null
    this._others = []
  }

  /** Another list can be under the pointer than the one the element comes from. */
  _look(context: ModifierContext): void {
    const { element, pointer } = context
    const doc = element.ownerDocument
    if (this._options.container || !pointer || !doc.elementsFromPoint) return
    const now = performance.now()
    clearTimeout(this._next)
    if (now - this._looked < LOOK) {
      // The pointer may stop before the next look is due.
      this._next = setTimeout(() => {
        this._look(context)
        this._run()
      }, LOOK)
      return
    }
    this._looked = now
    const { x, y } = pointer
    const under = doc.elementsFromPoint(x, y).find((el) => !element.contains(el) && !el.closest('[inert]')) as
      | HTMLElement
      | undefined
    if (!under) return
    const known = this._targets!
    this._others = this._ancestors(under).filter(({ el }) => !known.some((t) => t.el === el))
  }

  _stop(): void {
    if (this._frame) cancelAnimationFrame(this._frame)
    clearTimeout(this._next)
    this._frame = 0
    for (const release of this._held.values()) release()
    this._held.clear()
  }

  /** Smooth scrolling and snapping both undo a step that is made every frame. */
  _hold(el: Element): void {
    if (this._held.has(el)) return
    const { style } = el as HTMLElement
    const { scrollBehavior, scrollSnapType } = getComputedStyle(el)
    const before: Partial<CSSStyleDeclaration> = {}
    if (scrollBehavior === 'smooth') {
      before.scrollBehavior = style.scrollBehavior
      style.scrollBehavior = 'auto'
    }
    if (scrollSnapType && scrollSnapType !== 'none') {
      before.scrollSnapType = style.scrollSnapType
      style.scrollSnapType = 'none'
    }
    this._held.set(el, () => Object.assign(style, before))
  }

  _tick = (now: number): void => {
    const frames = Math.max(0, Math.min(now - this._last, 100)) / FRAME
    this._last = now
    // Still set while `onScroll` runs `modify` again, so that call does not start a second loop.
    const moving = this._scroll(frames)
    if (moving) this._onScroll?.()
    this._frame = moving && this._targets ? requestAnimationFrame(this._tick) : 0
  }

  _findTargets(element: HTMLElement): Target[] {
    this._element = element
    if (this._options.container) return [targetOf(this._options.container)]
    const doc = element.ownerDocument
    return [...this._ancestors(element.parentElement), targetOf(doc.scrollingElement ?? doc.documentElement)]
  }

  _ancestors(from: HTMLElement | null): Target[] {
    const found: Target[] = []
    for (let el = from; el; el = el.parentElement) {
      const { body, documentElement, scrollingElement } = el.ownerDocument
      if (el === body || el === documentElement || el === scrollingElement) break
      const { overflowX, overflowY } = getComputedStyle(el)
      if (/auto|scroll/.test(overflowX + overflowY)) found.push(targetOf(el))
    }
    return found
  }

  /** Speed for one axis, from -1 to 1. */
  _pull(at: number, start: number, end: number): number {
    const { acceleration } = this._options
    // A box smaller than two margins would pull both ways at its centre.
    const margin = Math.min(this._options.margin, (end - start) / 3)
    if (at < start + margin) return -Math.min(1, ((start + margin - at) / margin) * acceleration)
    if (at > end - margin) return Math.min(1, ((at - end + margin) / margin) * acceleration)
    return 0
  }

  /** Stop where the content ends, which is not where the dragged element sticks out of it. */
  _within(step: number, target: Target, axis: 'X' | 'Y', edge: number): number {
    const { el } = target
    const [at, size, view] =
      axis === 'X' ? [el.scrollLeft, el.scrollWidth, el.clientWidth] : [el.scrollTop, el.scrollHeight, el.clientHeight]
    // Sizes are 0 where there is no layout.
    if (!size || at + step <= target[`end${axis}`]) return step
    const { right, bottom } = this._element!.getBoundingClientRect()
    if ((axis === 'X' ? right : bottom) < edge + size - at - 1) target[`end${axis}`] = size - view
    return Math.max(0, Math.min(step, target[`end${axis}`] - at))
  }

  /** Returns false at the end of the scroller, and not when the step was only too small to show. */
  _step(target: Target, axis: 'X' | 'Y', by: number, edge: number): boolean {
    const { el } = target
    const side = axis === 'X' ? 'scrollLeft' : 'scrollTop'
    const key = axis === 'X' ? 'x' : 'y'
    const allowed = this._within(by, target, axis, edge)
    if (by && !allowed) return false
    const before = el[side]
    const want = before + allowed + this._rest[key]
    el[side] = want
    const off = want - el[side]
    const small = Math.abs(off) < 1
    if (el[side] === before && !small) return false
    this._rest[key] = small ? off : 0
    return true
  }

  _scroll(frames: number): boolean {
    const { x, y } = this._pointer
    const { speed, margin } = this._options
    let doneX = false
    let doneY = false
    for (const target of this._targets ? [...this._others, ...this._targets] : []) {
      const { el } = target
      const page = el === el.ownerDocument.scrollingElement || el === el.ownerDocument.documentElement
      const r = page ? null : el.getBoundingClientRect()
      const left = r?.left ?? 0
      const top = r?.top ?? 0
      const right = r?.right ?? window.innerWidth
      const bottom = r?.bottom ?? window.innerHeight
      const near = page || (x > left - margin && x < right + margin && y > top - margin && y < bottom + margin)
      if (!near) continue
      const px: number = doneX ? 0 : this._pull(x, left, right)
      const py: number = doneY ? 0 : this._pull(y, top, bottom)
      // Only scrolling tells whether there was room: at its end, the next one out takes over.
      if (px || py) this._hold(el)
      doneX ||= !!px && this._step(target, 'X', px * speed * frames, left)
      doneY ||= !!py && this._step(target, 'Y', py * speed * frames, top)
      if (doneX && doneY) break
    }
    return doneX || doneY
  }
}

export function autoScroll(options?: AutoScrollOptions): AutoScrollModifier {
  return new AutoScrollModifier(options)
}
