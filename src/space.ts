// Maps screen pixels, which pointers report, to the local pixels a transform is written in.

import type { Point } from './types'

export interface Placement extends Point {
  /** The rotation, scale and skew of the element's `transform`, kept when the position is rewritten. */
  rest: string
}

const IDENTITY = '1,0,0,1'

/** Split a computed `transform` into its translation and everything else. */
export function readPlacement(el: HTMLElement, out: Placement): Placement {
  const value = getComputedStyle(el).transform
  out.x = 0
  out.y = 0
  out.rest = ''
  if (!value || value === 'none') return out
  const open = value.indexOf('(')
  const name = value.slice(0, open)
  const n = value
    .slice(open + 1, value.indexOf(')'))
    .split(',')
    .map(parseFloat)
  if (name === 'matrix') {
    out.x = n[4] || 0
    out.y = n[5] || 0
    if (n.slice(0, 4).join() !== IDENTITY) out.rest = ` matrix(${n.slice(0, 4).join(', ')}, 0, 0)`
  } else if (name === 'matrix3d') {
    out.x = n[12] || 0
    out.y = n[13] || 0
    n[12] = n[13] = 0
    out.rest = ` matrix3d(${n.join(', ')})`
  } else if (name === 'translate3d' || name === 'translate') {
    // Engines without layout echo the authored value back instead of a matrix.
    out.x = n[0] || 0
    out.y = n[1] || 0
  }
  return out
}

export function writePlacement(el: HTMLElement, p: Placement): void {
  el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)${p.rest}`
}

type Linear = [number, number, number, number]

function multiply(m: Linear, n: Linear): Linear {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3]]
}

function rotateAndScale(style: CSSStyleDeclaration): Linear | null {
  const { rotate, scale } = style
  const turned = rotate && rotate !== 'none'
  const scaled = scale && scale !== 'none'
  if (!turned && !scaled) return null
  const angle = turned ? (parseFloat(rotate.split(' ').pop()!) * Math.PI) / 180 : 0
  const [sx = 1, sy = sx] = scaled ? scale.split(' ').map(parseFloat) : []
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return [cos * sx, sin * sx, -sin * sy, cos * sy]
}

function ownMatrix(style: CSSStyleDeclaration): Linear | null {
  const t = style.transform
  if (!t || !t.startsWith('matrix')) return null
  const n = t
    .slice(t.indexOf('(') + 1, -1)
    .split(',')
    .map(parseFloat)
  return n.length === 6 ? [n[0], n[1], n[2], n[3]] : [n[0], n[1], n[4], n[5]]
}

interface Scroller {
  el: Element
  left: number
  top: number
}

/**
 * The coordinate space one element moves in, captured when an interaction
 * starts. Accounts for scaled, rotated or zoomed ancestors, and for anything
 * that scrolls while the interaction runs.
 */
export class Space {
  scaleX = 1
  scaleY = 1
  private inverse: Linear | null = null
  private scrollers: Scroller[] = []
  private view: Window | null = null
  private viewX = 0
  private viewY = 0
  private inner = { x: 0, y: 0 }
  private outer = { x: 0, y: 0 }

  capture(el: HTMLElement): void {
    const doc = el.ownerDocument
    let style = getComputedStyle(el)
    let m: Linear | null = rotateAndScale(style)
    let fixed = style.position === 'fixed'
    this.scrollers.length = 0
    this.inner.x = this.inner.y = this.outer.x = this.outer.y = 0

    const join = (l: Linear | null) => {
      if (l && l.join() !== IDENTITY) m = m ? multiply(l, m) : l
    }
    let node: Element | null = parentOf(el)
    while (node) {
      style = getComputedStyle(node)
      join(ownMatrix(style))
      join(rotateAndScale(style))
      if (
        !fixed &&
        node !== doc.documentElement &&
        node !== doc.body &&
        (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth)
      ) {
        this.scrollers.push({ el: node, left: node.scrollLeft, top: node.scrollTop })
      }
      if (style.position === 'fixed') fixed = true
      node = parentOf(node)
    }
    const zoom = (el.parentElement as { currentCSSZoom?: number } | null)?.currentCSSZoom ?? 1
    if (zoom !== 1) join([zoom, 0, 0, zoom])

    this.view = fixed ? null : doc.defaultView
    this.viewX = this.view?.scrollX ?? 0
    this.viewY = this.view?.scrollY ?? 0

    this.inverse = null
    this.scaleX = this.scaleY = 1
    const found = m as Linear | null
    if (found) {
      const [a, b, c, d] = found
      const det = a * d - b * c
      if (det !== 0) {
        this.inverse = [d / det, -b / det, -c / det, a / det]
        this.scaleX = Math.hypot(a, b)
        this.scaleY = Math.hypot(c, d)
      }
    }
  }

  /** Re-read scroll positions. Returns false when nothing that carries the element moved. */
  readScroll(): boolean {
    let x = 0
    let y = 0
    for (const s of this.scrollers) {
      x += s.el.scrollLeft - s.left
      y += s.el.scrollTop - s.top
    }
    const vx = (this.view?.scrollX ?? 0) - this.viewX
    const vy = (this.view?.scrollY ?? 0) - this.viewY
    if (x === this.inner.x && y === this.inner.y && vx === this.outer.x && vy === this.outer.y) return false
    this.inner.x = x
    this.inner.y = y
    this.outer.x = vx
    this.outer.y = vy
    return true
  }

  /** Turn a pointer movement into local movement, including what scrolled underneath. */
  toLocal(dx: number, dy: number, withScroll: boolean, out: Point): void {
    if (withScroll) {
      dx += this.outer.x
      dy += this.outer.y
    }
    const m = this.inverse
    out.x = m ? m[0] * dx + m[2] * dy : dx
    out.y = m ? m[1] * dx + m[3] * dy : dy
    if (withScroll) {
      out.x += this.inner.x
      out.y += this.inner.y
    }
  }
}

function parentOf(node: Element): Element | null {
  if (node.assignedSlot) return node.assignedSlot
  if (node.parentElement) return node.parentElement
  const root = node.getRootNode()
  return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root.host : null
}
