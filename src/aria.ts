// ARIA accessibility support — live regions, attributes, and i18n messages

// ─── Messages (i18n) ───────────────────────────────────────────────
// All screen reader announcement strings. Override via setMessages()
// to translate to any language.

export interface AriaMessages {
  instructions: string
  pickedUp: (label: string, position: number, total: number) => string
  movedTo: (position: number, total: number) => string
  dropped: (label: string, position: number, total: number) => string
  dragPickedUp: string
  dragDropped: string
  dragCancelled: string
  /** A draggable came over a drop zone, left it, or was dropped on it. */
  zoneEntered: (zone: string) => string
  zoneLeft: (zone: string) => string
  zoneDropped: (zone: string) => string
  /** Stands in for the name of a drop zone without a label. */
  zone: string
  /** What the elements are called instead of their role. */
  draggable: string
  sortable: string
  handle: string
  /** The size after a handle was moved with the keyboard, in pixels. */
  resized: (width: number, height: number) => string
  turned: (degrees: number) => string
  /** Where a pivot was moved to, in percent of the size. */
  pivoted: (x: number, y: number) => string
  /** Stands in for the label of an item without text. */
  item: (position: number) => string
}

const defaultMessages: AriaMessages = {
  instructions:
    'Press Space or Enter to pick up. Use arrow keys to move. Press Space or Enter to drop. Press Escape to cancel.',
  pickedUp: (label, pos, total) => `Picked up ${label}, position ${pos} of ${total}`,
  movedTo: (pos, total) => `Moved to position ${pos} of ${total}`,
  dropped: (label, pos, total) => `Dropped ${label} in position ${pos} of ${total}`,
  dragPickedUp: 'Picked up',
  dragDropped: 'Dropped',
  dragCancelled: 'Cancelled',
  zoneEntered: (zone) => `Over ${zone}`,
  zoneLeft: (zone) => `Left ${zone}`,
  zoneDropped: (zone) => `Dropped on ${zone}`,
  zone: 'drop zone',
  draggable: 'draggable',
  sortable: 'sortable',
  handle: 'handle',
  resized: (width, height) => `${width} by ${height}`,
  turned: (degrees) => `${degrees} degrees`,
  pivoted: (x, y) => `Pivot ${x}% across, ${y}% down`,
  item: (pos) => `Item ${pos}`,
}

let messages: AriaMessages = { ...defaultMessages }

/** Override announcement messages for i18n / localization */
export function setMessages(custom: Partial<AriaMessages>): void {
  messages = { ...messages, ...custom }
  // Elements made before the translation was loaded share this text.
  if (instructions) ensureInstructions()
}

/** Get current messages (for reading) */
export function getMessages(): Readonly<AriaMessages> {
  return messages
}

// ─── Hidden text ────────────────────────────────────────────────────

function create(attrs: Record<string, string>): HTMLElement {
  const el = document.createElement('div')
  set(el, attrs)
  return el
}

let liveRegion: HTMLElement | undefined
let liveText: Text

/** @param near where the news is about. A modal dialog silences everything outside it, so the region goes inside. */
function openLiveRegion(near: Element | null): Text {
  if (!liveRegion) {
    liveText = document.createTextNode('')
    liveRegion = create({ 'aria-live': 'assertive', 'aria-atomic': 'true', role: 'status' })
    liveRegion.style.cssText =
      'position:fixed;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0'
  }
  const host = near?.closest('dialog[open], [aria-modal="true"]') ?? document.body
  if (liveRegion.parentNode !== host) host.append(liveRegion)
  // Page translators put their own elements in place of the text.
  if (liveText.parentNode !== liveRegion) liveRegion.replaceChildren(liveText)
  return liveText
}

export function announce(message: string, near: Element | null = document.activeElement): void {
  // Written into the same text node: adding one makes the browser match the page's :has() rules again.
  const text = openLiveRegion(near)
  // Setting the same text again is no change, and would not be read out.
  text.data = text.data === message ? message + ' ' : message
}

let instructions: HTMLElement | undefined

export function ensureInstructions(): string {
  if (!instructions?.isConnected) {
    // `hidden` still describes, even from outside a modal dialog, and is not read as part of the page.
    instructions = create({ id: 'pointrix-instructions', hidden: '' })
    document.body.append(instructions)
    openLiveRegion(null)
  }
  if (instructions.textContent !== messages.instructions) instructions.textContent = messages.instructions
  return instructions.id
}

// ─── Attributes ─────────────────────────────────────────────────────

function set(el: HTMLElement, attrs: Record<string, unknown>): void {
  for (const name in attrs) el.setAttribute(name, String(attrs[name]))
}

/** The attributes that were missing and are ours to take away again. */
const added = new WeakMap<HTMLElement, string[]>()

/** The descriptions an element has besides ours. */
const described = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== instructions?.id)

function clear(el: HTMLElement): void {
  for (const name of [...(added.get(el) ?? []), 'aria-grabbed', 'aria-posinset', 'aria-setsize']) {
    el.removeAttribute(name)
  }
  added.delete(el)
  const ids = described(el)
  if (ids.length) set(el, { 'aria-describedby': ids.join(' ') })
  else el.removeAttribute('aria-describedby')
}

/** @param keys whether the keys the instructions name do anything here */
function describe(el: HTMLElement, role: string, kind: 'draggable' | 'sortable' | 'handle', keys: boolean): void {
  const attrs: Record<string, unknown> = { tabindex: 0, role, 'aria-roledescription': messages[kind] }
  for (const name in attrs) if (el.hasAttribute(name)) delete attrs[name]
  added.set(el, [...(added.get(el) ?? []), ...Object.keys(attrs)])
  if (keys) attrs['aria-describedby'] = `${described(el).join(' ')} ${ensureInstructions()}`.trim()
  set(el, attrs)
}

/** A copy without what must be unique, and without what we added for the original. */
export function copyOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement
  for (const name of [...(added.get(el) ?? []), 'id', 'aria-describedby', 'aria-grabbed']) copy.removeAttribute(name)
  for (const inner of copy.querySelectorAll('[id]')) inner.removeAttribute('id')
  copy.style.transform = copy.style.cursor = copy.style.willChange = ''
  return copy
}

/** What a drop zone is called. */
export function zoneName(el: HTMLElement): string {
  const by = el.getAttribute('aria-labelledby')
  const text = by && el.ownerDocument.getElementById(by)?.textContent?.trim()
  return el.getAttribute('aria-label') || text || messages.zone
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

/** A button hides what is inside from screen readers, so one with controls of its own is a group. */
export function setDraggableAttrs(el: HTMLElement, keys = true): void {
  describe(el, el.querySelector(FOCUSABLE) ? 'group' : 'button', 'draggable', keys)
}

export function setDraggingAttrs(el: HTMLElement, grabbed: boolean): void {
  set(el, { 'aria-grabbed': grabbed })
}

/** Something that can be chosen. One with controls of its own cannot be a button, and only takes the focus. */
export function setItemAttrs(el: HTMLElement, chosen: boolean): void {
  if (!added.has(el)) {
    const role = el.querySelector(FOCUSABLE) ? 'group' : 'button'
    const attrs: Record<string, unknown> = { tabindex: 0, role }
    for (const name in attrs) if (el.hasAttribute(name)) delete attrs[name]
    added.set(el, [...Object.keys(attrs), 'aria-pressed'])
    set(el, attrs)
  }
  if (el.getAttribute('role') === 'button') set(el, { 'aria-pressed': chosen })
}

export const clearItemAttrs = clear
export const clearDraggableAttrs = clear

/** @param host what the handle belongs to, and may have become draggable before it had one */
export function setHandleAttrs(el: HTMLElement, host: HTMLElement): void {
  describe(el, 'button', 'handle', false)
  if (el !== host && added.get(host)?.includes('role')) set(host, { role: 'group' })
}

export const clearHandleAttrs = clear

export function setSortableItemAttrs(el: HTMLElement, index: number, total: number, isNew = true, keys = true): void {
  if (isNew) describe(el, 'option', 'sortable', keys)
  set(el, { 'aria-posinset': index + 1, 'aria-setsize': total })
}

export const clearSortableItemAttrs = clear

export function setSortableContainerAttrs(el: HTMLElement): void {
  if (!el.hasAttribute('role')) set(el, { role: 'listbox' })
}

export function clearSortableContainerAttrs(el: HTMLElement): void {
  if (el.getAttribute('role') === 'listbox') el.removeAttribute('role')
}

export function setDropzoneAttrs(el: HTMLElement, active = true): void {
  set(el, { 'aria-dropeffect': active ? 'move' : 'none' })
}

export function clearDropzoneAttrs(el: HTMLElement): void {
  el.removeAttribute('aria-dropeffect')
}
