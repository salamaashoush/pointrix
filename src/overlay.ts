// A copy that follows the pointer in the top layer, while the element itself stays in its place.
// Nothing clips it, and only apps that import it ship it.

import { copyOf } from './aria'
import { OVERLAY } from './overlay-class'
import { prefersReducedMotion } from './types'

export interface OverlayOptions {
  /** Make the element to show. Default: a copy of the dragged one. */
  element?: (source: HTMLElement) => HTMLElement
  /** Added to the copy, for a shadow or a tilt. */
  className?: string
  /**
   * How the copy ends when it goes to a place: a transition, your own
   * animation, or null for none. A copy that was dropped on a zone just goes.
   */
  drop?:
    | { duration?: number; easing?: string }
    | ((copy: HTMLElement, landing: HTMLElement) => Promise<unknown> | void)
    | null
}

/** One copy, for one drag. */
export interface Preview {
  readonly element: HTMLElement
  /** @param dx screen pixels since the start */
  move(dx: number, dy: number): void
  /** @param landing where to go before disappearing, if anywhere */
  end(landing: HTMLElement | null, done?: () => void): void
}

/** @param turn what rotates and scales the element on screen, as CSS */
export type Overlay = (source: HTMLElement, turn: string) => Preview

/** Styles that browsers give every popover. */
const POPOVER = ['color', 'backgroundColor', 'borderStyle', 'borderWidth', 'padding', 'overflow'] as const

export function overlay({ element, className, drop }: OverlayOptions = {}): Overlay {
  return (source, turn) => {
    const r = source.getBoundingClientRect()
    const copy = element?.(source) ?? copyOf(source)
    copy.classList.add(OVERLAY, ...(className?.split(' ').filter(Boolean) ?? []))
    copy.inert = true
    // Beside the source, so the page's selectors still match.
    ;(source.parentElement ?? document.body).append(copy)

    const { style } = copy
    const own = getComputedStyle(copy)
    const kept = POPOVER.map((name) => [name, own[name]] as const)
    for (const [name, value] of kept) style[name] = value
    const zoom = (copy as { currentCSSZoom?: number }).currentCSSZoom ?? 1
    const width = source.offsetWidth || r.width
    const height = source.offsetHeight || r.height
    Object.assign(style, {
      position: 'fixed',
      inset: 'auto',
      margin: '0',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'none',
      visibility: 'visible',
      left: `${r.left / zoom}px`,
      top: `${r.top / zoom}px`,
    })
    if (element) turn = ''
    else {
      Object.assign(style, {
        boxSizing: 'border-box',
        width: `${width}px`,
        height: `${height}px`,
        maxWidth: 'none',
        maxHeight: 'none',
        transformOrigin: 'center',
        left: `${(r.left + r.width / 2) / zoom - width / 2}px`,
        top: `${(r.top + r.height / 2) / zoom - height / 2}px`,
      })
      // Cells take their widths from a table that the copy is not in.
      const cells = (source as unknown as HTMLTableRowElement).cells
      for (let i = 0; i < (cells?.length ?? 0); i++)
        (copy.children[i] as HTMLElement).style.width = `${cells[i].offsetWidth}px`
      if (zoom !== 1) turn = ` scale(${1 / zoom})${turn}`
    }
    if (copy.showPopover && copy.isConnected) {
      copy.popover = 'manual'
      copy.showPopover()
    }

    const move = (dx: number, dy: number) => {
      style.transform = `translate3d(${dx / zoom}px, ${dy / zoom}px, 0)${turn}`
    }
    move(0, 0)

    return {
      element: copy,
      move,
      end(landing, done) {
        const finish = () => {
          copy.remove()
          done?.()
        }
        if (!landing || drop === null || prefersReducedMotion() || !copy.animate) {
          finish()
          return
        }
        // A framework renders the new order before the next frame.
        requestAnimationFrame(() => {
          if (typeof drop === 'function') {
            Promise.resolve()
              .then(() => drop(copy, landing))
              .catch(reportError)
              .then(finish)
            return
          }
          const from = copy.getBoundingClientRect()
          const to = landing.getBoundingClientRect()
          const x = (to.left + to.width / 2 - from.left - from.width / 2) / zoom
          const y = (to.top + to.height / 2 - from.top - from.height / 2) / zoom
          const { duration = 250, easing = 'cubic-bezier(0.25, 1, 0.5, 1)' } = drop ?? {}
          const glide = copy.animate({ translate: ['0px 0px', `${x}px ${y}px`] }, { duration, easing })
          glide.finished.then(finish, finish)
        })
      },
    }
  }
}
