// Sortable lists and grids that also scroll while something is held at an edge

import { find } from './dom'
import { autoScroll } from './modifiers/auto-scroll'
import type { AutoScrollOptions } from './modifiers/auto-scroll'
import { Sortable as Core } from './sortable-core'
import type { SortableOptions } from './sortable-core'
import type { Modifier } from './types'

export type { SortableOptions, SortEvent, SortStartEvent, SortTransferEvent } from './sortable-core'

export class Sortable extends Core {
  _makeScroller(options?: AutoScrollOptions): Modifier {
    return autoScroll(options)
  }
}

/** Make the items of a container sortable, given itself or by selector. */
export function sortable(container: HTMLElement | string, options?: SortableOptions): Sortable {
  return new Sortable(find(container), options)
}

export default sortable
