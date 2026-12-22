import type { Modifier } from '../types'

/**
 * Move only in some directions from the start, a multiple of `angle` degrees each (default 90). Usually with a
 * key, as design tools do: `when((e) => e.shiftKey, straight())`.
 */
export function straight({ angle = 90 }: { angle?: number } = {}): Modifier {
  const step = (angle * Math.PI) / 180
  return {
    name: 'straight',
    modify(context) {
      const { position, startPosition } = context
      const x = position.x - startPosition.x
      const y = position.y - startPosition.y
      const way = Math.round(Math.atan2(y, x) / step) * step
      const far = x * Math.cos(way) + y * Math.sin(way)
      position.x = startPosition.x + far * Math.cos(way)
      position.y = startPosition.y + far * Math.sin(way)
      context.only = Math.abs(Math.sin(way)) < 1e-6 ? 'x' : Math.abs(Math.cos(way)) < 1e-6 ? 'y' : undefined
    },
  }
}
