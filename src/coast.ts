import { clamp } from './dom'
import { prefersReducedMotion } from './types'
import type { Point } from './types'

export interface Momentum {
  friction?: number
  minSpeed?: number
  minVelocity?: number
}

/**
 * Go on with the speed of a release. Returns what stops it, or nothing if it
 * was too slow. `step` moves things on and may change the velocity, and `rest`
 * runs when it has slowed down.
 */
export function coast(
  v: Point,
  momentum: boolean | Momentum | undefined,
  step: (dt: number) => void,
  rest: () => void,
): (() => void) | undefined {
  if (!momentum) return
  const { friction = 0.13, minSpeed = 5, minVelocity = 10 } = momentum === true ? {} : momentum
  const slower = (limit: number) => Math.max(Math.abs(v.x), Math.abs(v.y)) <= limit
  if (prefersReducedMotion() || slower(minVelocity)) return
  let last = performance.now()
  const tick = (now: number) => {
    // The cap keeps a tab that was in the background from jumping.
    const dt = clamp(now - last, 0, 100) / 1000
    last = now
    const decay = friction ** dt
    v.x *= decay
    v.y *= decay
    step(dt)
    if (slower(minSpeed)) rest()
    else frame = requestAnimationFrame(tick)
  }
  let frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}
