import { prefersReducedMotion } from '../types'
import type { Modifier, Point } from '../types'

export interface SpringOptions {
  /** How hard it is pulled to the pointer (default 180). */
  stiffness?: number
  /** How soon it stops swinging (default 16). 2 × √stiffness and more never swings. */
  damping?: number
}

/**
 * Let the element trail behind the pointer as if on a spring. It goes on until it has caught up, also while the
 * pointer rests. Keys, and people who ask for less motion, move it directly.
 */
export function spring({ stiffness = 180, damping = 16 }: SpringOptions = {}): Modifier {
  let at: Point = { x: 0, y: 0 }
  let speed: Point = { x: 0, y: 0 }
  let goal: Point = { x: 0, y: 0 }
  let last = 0
  return {
    name: 'spring',
    onStart({ startPosition }) {
      at = { ...startPosition }
      goal = { ...startPosition }
      speed = { x: 0, y: 0 }
      last = 0
    },
    modify({ position, pointer, again }) {
      goal = { ...position }
      if (!pointer || !again || prefersReducedMotion()) {
        at = { ...position }
        return
      }
      const now = performance.now()
      const passed = last ? Math.min(now - last, 64) / 1000 : 1 / 60
      const steps = Math.ceil(passed * 240)
      const dt = passed / steps
      for (let i = 0; i < steps; i++) {
        for (const k of ['x', 'y'] as const) {
          speed[k] += ((goal[k] - at[k]) * stiffness - speed[k] * damping) * dt
          at[k] += speed[k] * dt
        }
      }
      const resting = Math.hypot(goal.x - at.x, goal.y - at.y) < 0.1 && Math.hypot(speed.x, speed.y) < 2
      if (resting) at = { ...goal }
      last = resting ? 0 : now
      Object.assign(position, at)
      if (!resting) again()
    },
    onEnd({ position, reverted }) {
      if (!reverted) Object.assign(position, goal)
    },
  }
}
