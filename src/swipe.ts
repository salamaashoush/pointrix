import type { InteractionEvent } from './nano'

export interface Swipe {
  direction: 'up' | 'down' | 'left' | 'right'
  /** Degrees, clockwise from the right. */
  angle: number
  /** Pixels per second. */
  speed: number
}

/** The swipe an end event finished with, or null if the pointer was slower than `minSpeed` (default 600 px/s). */
export function swipeOf(event: InteractionEvent, minSpeed = 600): Swipe | null {
  const v = event.pointers[0]?.velocity
  if (!v || event.cancelled) return null
  const speed = Math.hypot(v.x, v.y)
  if (speed < minSpeed) return null
  const angle = ((Math.atan2(v.y, v.x) * 180) / Math.PI + 360) % 360
  return { direction: (['right', 'down', 'left', 'up'] as const)[Math.round(angle / 90) % 4], angle, speed }
}
