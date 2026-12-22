// A view on something larger: pan and zoom, with a mouse, a trackpad, fingers or the space bar

import { coast } from './coast'
import type { Momentum } from './coast'
import { clamp, find, listen, stop } from './dom'
import { Gesturable } from './gesture'
import { Pointrix, getActiveInteractionCount } from './nano'
import type { Point } from './types'

export interface View extends Point {
  scale: number
}

export interface ViewportOptions {
  /** What is moved and scaled: an element inside, or a selector. Leave it out to draw it yourself in `onChange`. */
  content?: HTMLElement | string
  /** Smallest and largest scale (default 0.1 and 8). */
  min?: number
  max?: number
  /**
   * What a pressed pointer pans with. `'space'` (default) is the space bar or the
   * middle button, `'drag'` is also any drag that starts on nothing else.
   */
  pan?: 'space' | 'drag'
  /** Keep panning after a quick release (default true). */
  momentum?: boolean | Momentum
  /** The view changed. */
  onChange?: (view: View) => void
  /** Destroy it when this signal aborts. */
  signal?: AbortSignal
}

export class Viewport {
  readonly element: HTMLElement
  _content: HTMLElement | null
  _options: ViewportOptions
  _view: View = { x: 0, y: 0, scale: 1 }
  _hand: Pointrix
  _fingers: Gesturable
  _listeners: AbortController[]
  _spaced = false
  _halt: (() => void) | undefined

  constructor(element: HTMLElement, options: ViewportOptions = {}) {
    this.element = element
    this._options = { ...options }
    this._content = this._find()

    const pull = (p: Point) => this.panBy(p.x, p.y)
    this._hand = new Pointrix(element, {
      threshold: 2,
      // Two fingers pinch, and one belongs to what is in the view.
      ignoreFrom: options.pan === 'drag' ? undefined : '*',
      onMove: ({ pointers }) => pull(pointers[0].delta),
      onEnd: ({ pointers, cancelled }) => {
        const v = { ...pointers[0].velocity }
        const { momentum = true } = this._options
        const rest = () => (this._halt = undefined)
        if (!cancelled) this._halt = coast(v, momentum, (dt) => pull({ x: v.x * dt, y: v.y * dt }), rest)
      },
    })
    let last: Point = { x: 0, y: 0 }
    this._fingers = new Gesturable(element, {
      trackpad: true,
      onGestureStart: ({ center }) => {
        this._halt?.()
        last = { ...center }
      },
      onGestureMove: ({ center, scale, deltaScale }) => {
        pull({ x: center.x - last.x, y: center.y - last.y })
        last = { ...center }
        this.zoomTo((this._view.scale * scale) / (scale - deltaScale || scale), center)
      },
    })
    const space = (on: boolean) => {
      this._spaced = on
      element.style.cursor = on ? 'grab' : ''
    }
    this._listeners = [
      listen(
        element,
        {
          pointerdown: (e) => {
            this._halt?.()
            if (!this.enabled || (!this._spaced && e.button !== 1)) return
            // Before anything in the view hears of it.
            e.preventDefault()
            this._hand.startFromEvent(e)
          },
        },
        { capture: true },
      ),
      listen(
        element,
        {
          wheel: (e) => {
            // A pinch on a trackpad, which is the gesture's. During a drag the view holds still.
            if (!this.enabled || e.ctrlKey || getActiveInteractionCount()) return
            e.preventDefault()
            this._halt?.()
            // Lines instead of pixels.
            const unit = e.deltaMode ? 16 : 1
            if (e.metaKey)
              this.zoomTo(this._view.scale * Math.exp((-e.deltaY * unit) / 300), { x: e.clientX, y: e.clientY })
            else this.panBy(-e.deltaX * unit, -e.deltaY * unit)
          },
        },
        { passive: false },
      ),
      listen(element.ownerDocument, {
        keydown: (e) => {
          const { activeElement, body } = element.ownerDocument
          // On anything else that has the focus, the space bar means something already.
          if (e.key !== ' ' || (activeElement !== body && activeElement !== element)) return
          if (!element.matches(':hover') && activeElement !== element) return
          stop(e)
          space(true)
        },
        keyup: (e) => e.key === ' ' && this._spaced && space(false),
      }),
    ]
    this._listeners.push(listen(element.ownerDocument.defaultView ?? window, { blur: () => space(false) } as never))
    const { signal } = options
    if (signal?.aborted) this.destroy()
    else if (signal) this._listeners.push(listen(signal, { abort: () => this.destroy() }))
  }

  _find(): HTMLElement | null {
    const { content } = this._options
    const found = typeof content === 'string' ? this.element.querySelector<HTMLElement>(content) : (content ?? null)
    if (found) found.style.transformOrigin = '0 0'
    return found
  }

  get enabled(): boolean {
    return this._hand.enabled
  }
  set enabled(value: boolean) {
    this._halt?.()
    this._hand.enabled = this._fingers.enabled = value
  }

  /** Whether a pointer or fingers move it now. */
  get interacting(): boolean {
    return this._hand.interacting || this._fingers.interacting
  }

  /** Where the content's corner is, in pixels of the element, and how large it is shown. */
  get view(): Readonly<View> {
    return this._view
  }

  /** From the content's coordinates to pixels of the element, for a canvas and for `canvasDrag`. */
  get matrix(): { a: number; b: number; c: number; d: number; e: number; f: number } {
    const { x, y, scale } = this._view
    return { a: scale, b: 0, c: 0, d: scale, e: x, f: y }
  }

  _corner(): Point {
    const { left, top } = this.element.getBoundingClientRect()
    return { x: left + this.element.clientLeft, y: top + this.element.clientTop }
  }

  set({ x = this._view.x, y = this._view.y, scale = this._view.scale }: Partial<View>): void {
    const { min = 0.1, max = 8, onChange } = this._options
    this._view = { x, y, scale: clamp(scale, min, max) }
    if (this._content) this._content.style.transform = `translate(${x}px, ${y}px) scale(${this._view.scale})`
    onChange?.(this._view)
  }

  panBy(dx: number, dy: number): void {
    this.set({ x: this._view.x + dx, y: this._view.y + dy })
  }

  /** @param at a point of the window that stays where it is. Default: the middle of the element. */
  zoomTo(scale: number, at?: Point): void {
    const { min = 0.1, max = 8 } = this._options
    const corner = this._corner()
    const { clientWidth, clientHeight } = this.element
    const p = at ? { x: at.x - corner.x, y: at.y - corner.y } : { x: clientWidth / 2, y: clientHeight / 2 }
    const next = clamp(scale, min, max)
    const { x, y, scale: was } = this._view
    this.set({ x: p.x - ((p.x - x) * next) / was, y: p.y - ((p.y - y) * next) / was, scale: next })
  }

  /** Show all of a part of the content, in the middle. */
  fit(part: { x: number; y: number; width: number; height: number }, margin = 32): void {
    const { min = 0.1, max = 8 } = this._options
    const { clientWidth: w, clientHeight: h } = this.element
    const scale = clamp(Math.min((w - margin * 2) / part.width, (h - margin * 2) / part.height), min, max)
    this.set({
      x: (w - part.width * scale) / 2 - part.x * scale,
      y: (h - part.height * scale) / 2 - part.y * scale,
      scale,
    })
  }

  /** Which point of the content is at a point of the window, such as an event's `clientX` and `clientY`. */
  toContent(x: number, y: number): Point {
    const corner = this._corner()
    const { x: left, y: top, scale } = this._view
    return { x: (x - corner.x - left) / scale, y: (y - corner.y - top) / scale }
  }

  updateOptions(partial: Partial<ViewportOptions>): void {
    Object.assign(this._options, partial)
    if ('content' in partial) this._content = this._find()
    if ('content' in partial || 'min' in partial || 'max' in partial) this.set({})
    if ('pan' in partial) this._hand.updateOptions({ ignoreFrom: partial.pan === 'drag' ? undefined : '*' })
  }

  destroy(): void {
    this._halt?.()
    for (const l of this._listeners) l.abort()
    this._hand.destroy()
    this._fingers.destroy()
    this.element.style.cursor = ''
  }
}

/** Pan and zoom what is in an element, given itself or by selector. */
export function viewport(element: HTMLElement | string, options?: ViewportOptions): Viewport {
  return new Viewport(find(element), options)
}

export default viewport
