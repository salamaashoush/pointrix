import type { Modifier } from '../types'

/** What can be moved along: a `Draggable`, or anything with these two. */
export interface Companion {
  getPosition(): { x: number; y: number }
  setPosition(x: number, y: number): void
}

/**
 * Move others along, such as everything else that is selected. Put it last, so
 * that they follow what snapping and limits left of the movement.
 */
export function together(others: () => Iterable<Companion>): Modifier {
  let starts: Array<[Companion, number, number]> = []
  const follow: Modifier['modify'] = ({ position, startPosition }) => {
    for (const [it, x, y] of starts) it.setPosition(x + position.x - startPosition.x, y + position.y - startPosition.y)
  }
  return {
    name: 'together',
    onStart() {
      starts = Array.from(others(), (it) => {
        const { x, y } = it.getPosition()
        return [it, x, y]
      })
    },
    modify: follow,
    onEnd(context) {
      if (context.reverted) for (const [it, x, y] of starts) it.setPosition(x, y)
      else follow(context)
    },
  }
}
