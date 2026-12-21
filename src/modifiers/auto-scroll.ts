import type { Modifier, ModifierContext, Point } from '../types'

export interface AutoScrollOptions {
  /** What to scroll. Default: every scrollable ancestor, innermost first, then the page. */
  container?: HTMLElement | Window
  /** Top speed, in pixels per 60 Hz frame (default 10). */
  speed?: number
  /** Distance from an edge at which scrolling starts (default 50). */
  margin?: number
  /** How soon top speed is reached on the way to the edge. 1 is only at the edge (default 5). */
  acceleration?: number
}

const FRAME = 1000 / 60

/** Scrolls while the pointer is near an edge, and keeps going when it is held still there. */
export class AutoScrollModifier implements Modifier {
  public name = 'auto-scroll'
  private options: Required<Omit<AutoScrollOptions, 'container'>> & { container: HTMLElement | null }
  private frame = 0
  private last = 0
  private pointer: Point = { x: 0, y: 0 }
  private targets: Element[] | null = null
  private onScroll: (() => void) | undefined

  constructor(options: AutoScrollOptions = {}) {
    const { container, speed = 10, margin = 50, acceleration = 5 } = options
    this.options = { container: container && 'nodeType' in container ? container : null, speed, margin, acceleration }
  }

  onStart(context: ModifierContext): void {
    this.stop()
    this.targets = this.findTargets(context.element)
  }

  modify(context: ModifierContext): void {
    if (context.pointer === null) return
    this.targets ??= this.findTargets(context.element)
    this.onScroll = context.onScroll
    this.pointer.x = context.pointer?.x ?? context.position.x + context.delta.x
    this.pointer.y = context.pointer?.y ?? context.position.y + context.delta.y
    if (this.frame) return
    this.last = performance.now()
    if (this.scroll(1)) this.frame = requestAnimationFrame(this.tick)
  }

  onEnd(): void {
    this.stop()
    this.targets = null
  }

  private stop(): void {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private tick = (now: number): void => {
    const frames = Math.max(0, Math.min(now - this.last, 100)) / FRAME
    this.last = now
    // Still set while `onScroll` runs `modify` again, so that call does not start a second loop.
    const moving = this.scroll(frames)
    if (moving) this.onScroll?.()
    this.frame = moving && this.targets ? requestAnimationFrame(this.tick) : 0
  }

  private findTargets(element: HTMLElement): Element[] {
    if (this.options.container) return [this.options.container]
    const doc = element.ownerDocument
    const page = doc.scrollingElement ?? doc.documentElement
    const found: Element[] = []
    for (let el = element.parentElement; el && el !== page && el !== doc.body; el = el.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(el)
      if (/auto|scroll/.test(overflowX + overflowY)) found.push(el)
    }
    found.push(page)
    return found
  }

  /** Speed for one axis, from -1 to 1. */
  private pull(at: number, start: number, end: number): number {
    const { acceleration } = this.options
    // A box smaller than two margins would pull both ways at its centre.
    const margin = Math.min(this.options.margin, (end - start) / 3)
    if (at < start + margin) return -Math.min(1, ((start + margin - at) / margin) * acceleration)
    if (at > end - margin) return Math.min(1, ((at - end + margin) / margin) * acceleration)
    return 0
  }

  private scroll(frames: number): boolean {
    const { x, y } = this.pointer
    const { speed, margin } = this.options
    let doneX = false
    let doneY = false
    for (const el of this.targets ?? []) {
      const page = el === el.ownerDocument.scrollingElement || el === el.ownerDocument.documentElement
      const r = page ? null : el.getBoundingClientRect()
      const left = r?.left ?? 0
      const top = r?.top ?? 0
      const right = r?.right ?? window.innerWidth
      const bottom = r?.bottom ?? window.innerHeight
      const near = page || (x > left - margin && x < right + margin && y > top - margin && y < bottom + margin)
      if (!near) continue
      const px = doneX ? 0 : this.pull(x, left, right)
      const py = doneY ? 0 : this.pull(y, top, bottom)
      // Only scrolling tells whether there was room: at its end, the next one out takes over.
      if (px) {
        const before = el.scrollLeft
        el.scrollLeft += px * speed * frames
        doneX = el.scrollLeft !== before || frames === 0
      }
      if (py) {
        const before = el.scrollTop
        el.scrollTop += py * speed * frames
        doneY = el.scrollTop !== before || frames === 0
      }
      if (doneX && doneY) break
    }
    return doneX || doneY
  }
}

export function autoScroll(options?: AutoScrollOptions): AutoScrollModifier {
  return new AutoScrollModifier(options)
}
