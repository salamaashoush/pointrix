import type { InteractionEvent } from '../nano'
import type { Modifier } from '../types'

/**
 * Run a modifier only while a test holds, such as snapping unless Alt is down:
 * `when((e) => !e.altKey, snapGrid({ x: 20, y: 20 }))`. A key counts as soon as it is pressed.
 */
export function when(test: (event: InteractionEvent) => boolean, modifier: Modifier): Modifier {
  return {
    name: modifier.name,
    onStart: (context) => modifier.onStart?.(context),
    modify(context) {
      if (context.event && test(context.event)) modifier.modify(context)
      else modifier.onSkip?.()
    },
    // Always, as it may have something to clean up.
    onEnd: (context) => modifier.onEnd?.(context),
  }
}
