// Picking up, moving and dropping with a game controller

import { instancesOf } from './nano'
import type { Pointrix } from './nano'

export interface GamepadOptions {
  /** Pixels a second with the stick all the way out (default 700). */
  speed?: number
  /** How far the stick has to move to count, from 0 to 1 (default 0.2). */
  deadzone?: number
  /** Buttons that pick up and drop, and that cancel (default 0 and 1, the lower and the right one). */
  grabButton?: number
  cancelButton?: number
  /** Where the focus can go while nothing is held (default the page). */
  within?: ParentNode
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
/** The cross, as x and y. */
const CROSS: Array<[button: number, x: number, y: number]> = [
  [12, 0, -1],
  [13, 0, 1],
  [14, -1, 0],
  [15, 1, 0],
]

/** Take the element with the focus, or the item of a list that it is in. */
function pickUp(): Pointrix | undefined {
  const focused = document.activeElement as HTMLElement | null
  for (const it of focused ? instancesOf(focused) : []) if ('getPosition' in it && it.grab()) return it
  for (let el = focused; el?.parentElement; el = el.parentElement)
    for (let up: HTMLElement | null = el.parentElement; up; up = up.parentElement)
      for (const it of instancesOf(up))
        if ('container' in it && (it as Pointrix & { grab(item: HTMLElement): boolean }).grab(el)) return it
  return undefined
}

/** Focus the nearest control in a direction. */
function look(x: number, y: number, within: ParentNode): void {
  const from = document.activeElement?.getBoundingClientRect() ?? new DOMRect()
  let best: HTMLElement | undefined
  let least = Infinity
  for (const el of within.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    const r = el.getBoundingClientRect()
    if (el === document.activeElement || !r.width || el.closest('[inert]')) continue
    const dx = r.left + r.width / 2 - from.left - from.width / 2
    const dy = r.top + r.height / 2 - from.top - from.height / 2
    const ahead = dx * x + dy * y
    const aside = Math.abs(dx * y) + Math.abs(dy * x)
    if (ahead > 1 && ahead + aside * 2 < least) [least, best] = [ahead + aside * 2, el]
  }
  best?.focus()
}

/**
 * Use every draggable, sortable and drop zone of the page with a game controller. The cross or the stick moves
 * the focus, a button picks up, the stick moves, and the button drops. It asks the controller only while one is
 * connected. Returns what stops it.
 */
export function gamepad(options: GamepadOptions = {}): () => void {
  const { speed = 700, deadzone = 0.2, grabButton = 0, cancelButton = 1, within = document } = options
  let held: Pointrix | undefined
  let frame = 0
  let last = 0
  let before: boolean[] = []
  /** The direction the focus went last, and when it may go on. */
  let next = 0

  const tick = (now: number) => {
    const pad = navigator.getGamepads().find((p) => p?.connected)
    frame = 0
    if (!pad) {
      held?.cancel(true)
      held = undefined
      return
    }
    frame = requestAnimationFrame(tick)
    const passed = Math.min(now - last, 50) / 1000
    last = now
    if (!document.hasFocus()) return
    const down = pad.buttons.map((b) => b.pressed)
    const pressed = (i: number) => down[i] && !before[i]
    if (held && !held.interacting) held = undefined
    let [x = 0, y = 0] = pad.axes
    if (Math.hypot(x, y) < deadzone) x = y = 0
    for (const [button, dx, dy] of CROSS) if (down[button]) [x, y] = [dx, dy]

    if (pressed(grabButton)) {
      if (held) {
        held.release()
        held = undefined
      } else {
        held = pickUp()
        // Something else that has the focus is pressed, as with Enter.
        if (!held) (document.activeElement as HTMLElement | null)?.click()
      }
    } else if (held && pressed(cancelButton)) {
      held.cancel(true)
      held = undefined
    }
    if (held && (x || y)) held.moveBy(x * speed * passed, y * speed * passed)
    else if (!held && Math.max(Math.abs(x), Math.abs(y)) > 0.5) {
      if (now >= next) {
        const flat = Math.abs(x) > Math.abs(y)
        look(flat ? Math.sign(x) : 0, flat ? 0 : Math.sign(y), within)
        next = now + 220
      }
    } else next = 0
    before = down
  }
  const start = () => {
    last = performance.now()
    frame ||= requestAnimationFrame(tick)
  }
  addEventListener('gamepadconnected', start)
  if (navigator.getGamepads?.().some(Boolean)) start()
  return () => {
    removeEventListener('gamepadconnected', start)
    cancelAnimationFrame(frame)
    held?.cancel(true)
  }
}

export default gamepad
