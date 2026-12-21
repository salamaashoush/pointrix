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
}

let messages: AriaMessages = { ...defaultMessages }

/** Override announcement messages for i18n / localization */
export function setMessages(custom: Partial<AriaMessages>): void {
  messages = { ...messages, ...custom }
}

/** Get current messages (for reading) */
export function getMessages(): Readonly<AriaMessages> {
  return messages
}

// ─── Hidden text ────────────────────────────────────────────────────

function hidden(attrs: Record<string, string>): HTMLElement {
  const el = document.createElement('div')
  set(el, attrs)
  el.style.cssText =
    'position:fixed;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0'
  document.body.append(el)
  return el
}

let liveRegion: HTMLElement | undefined

export function announce(message: string): void {
  if (!liveRegion?.isConnected) {
    liveRegion = hidden({ 'aria-live': 'assertive', 'aria-atomic': 'true', role: 'status' })
  }
  // Setting the same text again is no change, and would not be read out.
  liveRegion.textContent = liveRegion.textContent === message ? message + ' ' : message
}

let instructions: HTMLElement | undefined

export function ensureInstructions(): string {
  if (!instructions?.isConnected) instructions = hidden({ id: 'pointrix-instructions' })
  if (instructions.textContent !== messages.instructions) instructions.textContent = messages.instructions
  return instructions.id
}

// ─── Attributes ─────────────────────────────────────────────────────

function set(el: HTMLElement, attrs: Record<string, unknown>): void {
  for (const name in attrs) el.setAttribute(name, String(attrs[name]))
}

function clear(el: HTMLElement): void {
  for (const name of ['roledescription', 'grabbed', 'describedby', 'posinset', 'setsize']) {
    el.removeAttribute(`aria-${name}`)
  }
}

function describe(el: HTMLElement, role: string, kind: string): void {
  if (!el.hasAttribute('tabindex')) set(el, { tabindex: 0 })
  if (!el.hasAttribute('role')) set(el, { role })
  set(el, { 'aria-roledescription': kind, 'aria-describedby': ensureInstructions() })
}

export function setDraggableAttrs(el: HTMLElement): void {
  describe(el, 'button', 'draggable')
}

export function setDraggingAttrs(el: HTMLElement, grabbed: boolean): void {
  set(el, { 'aria-grabbed': grabbed })
}

export const clearDraggableAttrs = clear

export function setSortableItemAttrs(el: HTMLElement, index: number, total: number, isNew = true): void {
  if (isNew) describe(el, 'option', 'sortable')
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
