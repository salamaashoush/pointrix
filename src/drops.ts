// Lets Draggable talk to drop zones without shipping them: the first Dropzone
// plugs the manager in, and an app without zones never loads it.

import type { DropzoneManager } from './dropzone'

export const drops: { manager: typeof DropzoneManager | null } = { manager: null }
