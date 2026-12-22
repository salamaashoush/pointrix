// What the browser itself drags: files from the desktop, and things from other windows and apps

import { find, listen, mark, safely } from './dom'

export interface NativeDrop {
  files: File[]
  /** Files that `accept`, `maxSize` or `multiple` turned away. */
  rejected: File[]
  /** What came along of the `types` you asked for. */
  data: Record<string, string>
  /** How it came in. */
  via: 'drop' | 'pick' | 'paste'
  /** Where it was dropped, in the window. 0 for the others. */
  x: number
  y: number
}

export interface NativeDropOptions {
  /** Which files, as in `<input accept>`: `'image/*,.pdf'`. Default: any. False for none. */
  accept?: string | false
  /** Other kinds of data to take, such as `['text/uri-list', 'text/plain']`. */
  types?: string[]
  /** More than one file (default true). */
  multiple?: boolean
  /** Largest size of a file, in bytes. */
  maxSize?: number
  /** Look into dropped folders (default false). */
  folders?: boolean
  /**
   * Click, Enter and Space open the file picker (default true). Nobody can drag from the desktop with a keyboard,
   * so without this give people another way.
   */
  pick?: boolean
  /** Take what is pasted while the focus is inside (default true). */
  paste?: boolean
  /** Added while something that fits is dragged anywhere over the page. */
  activeClass?: string
  /** Added while it is over this element. */
  hoverClass?: string
  onDrop?: (drop: NativeDrop) => void
  /** Destroy it when this signal aborts. */
  signal?: AbortSignal
}

const CONTROLS = 'a[href], button, input, select, textarea, label, summary'

function fits(file: { name: string; type: string }, accept: string | undefined): boolean {
  const wanted = (accept ?? '')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return (
    !wanted.length ||
    wanted.some((w) =>
      w[0] === '.' ? name.endsWith(w) : w.endsWith('/*') ? type.startsWith(w.slice(0, -1)) : type === w,
    )
  )
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) return [await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail))]
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const found: File[] = []
  // It hands out a hundred at a time.
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail))
    if (!some.length) return found
    for (const inner of some) found.push(...(await filesIn(inner)))
  }
}

const zones = new Set<NativeDropzone>()
let page: AbortController | undefined
let quiet: ReturnType<typeof setTimeout> | undefined

function leaveAll(): void {
  clearTimeout(quiet)
  for (const z of zones) z._show(false, false)
}

/** One set of listeners for all zones. A file that misses them would otherwise replace the page. */
function watchPage(): void {
  page ??= listen(document, {
    dragover: (e) => {
      const { dataTransfer: from } = e
      if (!from) return
      const over = [...zones]
        .filter((z) => z.element.contains(e.target as Node))
        .sort((a, b) => (a.element.contains(b.element) ? 1 : -1))
      const taker = over.find((z) => z._takes(from))
      if (taker || from.types.includes('Files')) {
        e.preventDefault()
        from.dropEffect = taker ? 'copy' : 'none'
      }
      for (const z of zones) z._show(z._takes(from), z === taker)
      clearTimeout(quiet)
      // Nothing is sent when it is cancelled over another window.
      quiet = setTimeout(leaveAll, 600)
    },
    dragleave: (e) => {
      if (!e.relatedTarget && (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight))
        leaveAll()
    },
    drop: (e) => {
      const { dataTransfer: from } = e
      const taker = [...zones].find((z) => z._over)
      leaveAll()
      if (!from || (!taker && !from.types.includes('Files'))) return
      e.preventDefault()
      void taker?._receive(from, 'drop', e.clientX, e.clientY)
    },
    dragend: leaveAll,
  })
}

/** Takes files and data from outside the page: dropped, picked or pasted. */
export class NativeDropzone {
  readonly element: HTMLElement
  _native: NativeDropOptions
  _over = false
  _listening: AbortController
  _signal: AbortController | undefined
  /** Attributes that are ours to take away. */
  _added: string[] = []

  constructor(element: HTMLElement, options: NativeDropOptions = {}) {
    this.element = element
    this._native = { ...options }
    zones.add(this)
    watchPage()
    this._describe()
    this._listening = listen(element, {
      click: (e) => {
        if (this._picks && !this._isControl(e.target)) this.open()
      },
      keydown: (e) => {
        if (!this._picks || e.target !== element || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        if (!e.repeat) this.open()
      },
      paste: (e) => {
        const { clipboardData: from } = e
        const typing = (e.target as Element).closest('input, textarea, [contenteditable]')
        if (this._native.paste === false || typing || !from || !this._takes(from)) return
        e.preventDefault()
        void this._receive(from, 'paste')
      },
    })
    const { signal } = options
    if (signal?.aborted) this.destroy()
    else if (signal) this._signal = listen(signal, { abort: () => this.destroy() })
  }

  get _picks(): boolean {
    return this._native.pick !== false && this._native.accept !== false
  }

  _isControl(target: EventTarget | null): boolean {
    const control = (target as Element).closest(CONTROLS)
    return !!control && control !== this.element && this.element.contains(control)
  }

  _describe(): void {
    const el = this.element
    for (const name of this._added) el.removeAttribute(name)
    this._added = []
    if (!this._picks || el.matches(CONTROLS)) return
    for (const [name, value] of [
      ['tabindex', '0'],
      ['role', el.querySelector(CONTROLS) ? 'group' : 'button'],
    ]) {
      if (el.hasAttribute(name)) continue
      el.setAttribute(name, value)
      this._added.push(name)
    }
  }

  /** Before the drop the browser tells the kinds, and no names. */
  _takes(from: DataTransfer): boolean {
    const { accept, types = [] } = this._native
    if (types.some((t) => from.types.includes(t))) return true
    if (accept === false || !from.types.includes('Files')) return false
    const kinds = [...from.items].filter((i) => i.kind === 'file' && i.type)
    // One that goes by its ending may still fit.
    return (
      !accept ||
      /(^|,)\s*\./.test(accept) ||
      !kinds.length ||
      kinds.some(({ type }) => fits({ name: '', type }, accept))
    )
  }

  _show(active: boolean, over: boolean): void {
    this._over = over
    mark(this.element, this._native.activeClass, active)
    mark(this.element, this._native.hoverClass, over)
  }

  async _receive(from: DataTransfer, via: NativeDrop['via'], x = 0, y = 0): Promise<void> {
    const { types = [], folders, accept } = this._native
    // All of this is gone after the event.
    const data = Object.fromEntries(types.filter((t) => from.types.includes(t)).map((t) => [t, from.getData(t)]))
    const files = [...from.files]
    const entries = folders ? [...from.items].map((i) => i.webkitGetAsEntry?.()).filter((e) => !!e) : []
    const all = entries.some((e) => e.isDirectory) ? (await Promise.all(entries.map(filesIn))).flat() : files
    this._deliver(accept === false ? [] : all, data, via, x, y)
  }

  _deliver(all: File[], data: Record<string, string>, via: NativeDrop['via'], x: number, y: number): void {
    const { accept, multiple = true, maxSize = Infinity, onDrop } = this._native
    const files: File[] = []
    const rejected: File[] = []
    for (const f of all) {
      const good = fits(f, accept || undefined) && f.size <= maxSize && (multiple || !files.length)
      ;(good ? files : rejected).push(f)
    }
    if (all.length || Object.keys(data).length) safely(() => onDrop?.({ files, rejected, data, via, x, y }))
  }

  /** Open the file picker. Browsers allow it only in answer to a click or a key. */
  open(): void {
    const { accept, multiple = true } = this._native
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept || ''
    input.multiple = multiple
    input.onchange = () => this._deliver([...(input.files ?? [])], {}, 'pick', 0, 0)
    input.click()
  }

  updateOptions(partial: Partial<NativeDropOptions>): void {
    this._show(false, false)
    Object.assign(this._native, partial)
    this._describe()
  }

  destroy(): void {
    this._show(false, false)
    this._listening.abort()
    this._signal?.abort()
    for (const name of this._added) this.element.removeAttribute(name)
    this._added = []
    zones.delete(this)
    if (zones.size) return
    clearTimeout(quiet)
    page?.abort()
    page = undefined
  }
}

/** Take files and data from outside the page: dropped, chosen in the file picker, or pasted. */
export function nativeDrop(element: HTMLElement | string, options?: NativeDropOptions): NativeDropzone {
  return new NativeDropzone(find(element), options)
}

export interface NativeDragOptions {
  /** What others get, by kind: `{ 'text/plain': 'Hello', 'text/uri-list': 'https://example.com' }`. */
  data: Record<string, string> | (() => Record<string, string>)
  effect?: DataTransfer['effectAllowed']
  /** Shown under the pointer. Default: a picture of the element. */
  image?: HTMLElement
  onStart?: () => void
  /** @param effect what became of it: `'none'` if nobody took it */
  onEnd?: (effect: DataTransfer['dropEffect']) => void
}

/** Let the browser drag an element, so that it can leave for another window or app. Returns what stops that. */
export function nativeDrag(element: HTMLElement | string, options: NativeDragOptions): () => void {
  const el = find(element)
  const { draggable } = el
  el.draggable = true
  const listening = listen(el, {
    dragstart: (e) => {
      if (e.target !== el || !e.dataTransfer) return
      const { data, effect, image, onStart } = options
      const all = typeof data === 'function' ? data() : data
      for (const kind in all) e.dataTransfer.setData(kind, all[kind])
      if (effect) e.dataTransfer.effectAllowed = effect
      if (image) e.dataTransfer.setDragImage(image, 0, 0)
      onStart?.()
    },
    dragend: (e) => options.onEnd?.(e.dataTransfer?.dropEffect ?? 'none'),
  })
  return () => {
    listening.abort()
    el.draggable = draggable
  }
}
