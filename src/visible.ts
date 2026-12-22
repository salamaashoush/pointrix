// Where an element can be seen: not where a scroller has clipped it, and through same-origin iframes.

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

const box = (left: number, top: number, right: number, bottom: number): Box => ({
  left,
  top,
  right,
  bottom,
  width: Math.max(0, right - left),
  height: Math.max(0, bottom - top),
})

const meet = (a: Box, b: Box | undefined): Box =>
  b
    ? box(Math.max(a.left, b.left), Math.max(a.top, b.top), Math.min(a.right, b.right), Math.min(a.bottom, b.bottom))
    : a

/** What the ancestors of an element leave visible. `seen` spares siblings the same walk. */
function clip(el: Element, seen: Map<Element, Box | undefined>): Box | undefined {
  const { position } = getComputedStyle(el)
  if (position === 'fixed') return
  const outer =
    position === 'absolute'
      ? (el as HTMLElement).offsetParent
      : (el.assignedSlot ?? el.parentElement ?? (el.getRootNode() as ShadowRoot).host)
  // The page scrolls with the viewport, which clips the pointer just as much.
  if (!outer || outer === el.ownerDocument.body || outer === el.ownerDocument.documentElement) return
  if (seen.has(outer)) return seen.get(outer)
  let found = clip(outer, seen)
  const { overflowX, overflowY } = getComputedStyle(outer)
  if (/auto|scroll|hidden|clip/.test(overflowX + overflowY)) found = meet(outer.getBoundingClientRect(), found)
  seen.set(outer, found)
  return found
}

/** Turns coordinates of the element's own window into those of the outermost one it can reach. */
export function toTop(el: Element): ((b: Box) => Box) | undefined {
  let map: ((b: Box) => Box) | undefined
  let view = el.ownerDocument.defaultView
  while (view) {
    let frame: HTMLElement | null = null
    try {
      frame = view.frameElement as HTMLElement | null
    } catch {
      // Another origin.
    }
    if (!frame) break
    const r = frame.getBoundingClientRect()
    const sx = r.width / frame.offsetWidth || 1
    const sy = r.height / frame.offsetHeight || 1
    const x = r.left + frame.clientLeft * sx
    const y = r.top + frame.clientTop * sy
    const inner = map
    map = (b) => {
      const { left, top, right, bottom } = inner ? inner(b) : b
      return box(left * sx + x, top * sy + y, right * sx + x, bottom * sy + y)
    }
    view = frame.ownerDocument.defaultView
  }
  return map
}

/** The part of an element that shows, in its own window. */
export function shownBox(el: HTMLElement, seen: Map<Element, Box | undefined>): Box {
  return meet(el.getBoundingClientRect(), clip(el, seen))
}

/** The same in the outermost window it can reach. */
export function visibleBox(el: HTMLElement, seen: Map<Element, Box | undefined>): Box {
  const shown = shownBox(el, seen)
  return toTop(el)?.(shown) ?? shown
}
