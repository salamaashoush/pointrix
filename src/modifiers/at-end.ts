import type { Modifier } from '../types'

/** Let the element move freely, and run a modifier only where it is let go: `atEnd(snapGrid({ x: 20, y: 20 }))`. */
export function atEnd(modifier: Modifier): Modifier {
  return {
    name: modifier.name,
    onStart: (context) => modifier.onStart?.(context),
    modify() {},
    onEnd(context) {
      modifier.modify(context)
      modifier.onEnd?.(context)
    },
  }
}
