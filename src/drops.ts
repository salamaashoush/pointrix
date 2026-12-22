// Lets a drag talk to drop zones and lists without shipping them: the first
// Dropzone or Sortable plugs itself in, and an app without them never loads them.

import type { DropzoneManager } from './dropzone'
import type { Guest } from './sortable'

export const drops: {
  manager: typeof DropzoneManager | null
  visit: ((el: HTMLElement, group: string, data: unknown) => Guest) | null
} = { manager: null, visit: null }
