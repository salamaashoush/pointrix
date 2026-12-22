import type { Modifier } from '../types'

export interface StopsOptions {
  /** Where it can come to rest, as positions. */
  x?: number[]
  y?: number[]
  /** How far ahead a throw counts, in seconds of the speed it was let go with (default 0.2). */
  reach?: number
  /** Where it goes, as places in those lists. */
  onStop?: (stop: { x?: number; y?: number }) => void
}

const nearest = (stops: number[], to: number) =>
  stops.reduce((best, s, i) => (Math.abs(s - to) < Math.abs(stops[best] - to) ? i : best), 0)

/**
 * Come to rest at one of a few places, for sheets, drawers, switches and carousels. A quick flick goes to the
 * next one. With the keyboard, any movement does.
 */
export function stops({ reach = 0.2, onStop, ...lists }: StopsOptions): Modifier {
  return {
    name: 'stops',
    modify() {},
    onEnd({ position, startPosition, velocity, event, reverted }) {
      if (reverted) return
      const found: { x?: number; y?: number } = {}
      for (const k of ['x', 'y'] as const) {
        const all = lists[k]
        if (!all?.length) continue
        const way = Math.sign(position[k] - startPosition[k])
        let i = nearest(all, position[k] + velocity[k] * reach)
        if (event?.input === 'keyboard' && way) {
          // The nearest of those that lie ahead, so that one key press is enough.
          const ahead = all.filter((s) => (s - startPosition[k]) * way > 0.5)
          if (ahead.length) i = all.indexOf(ahead[nearest(ahead, position[k])])
        }
        found[k] = i
        position[k] = all[i]
      }
      onStop?.(found)
    },
  }
}
