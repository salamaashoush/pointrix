// Long random sequences of input and API calls, from outside and inside callbacks.
import { expect, test } from '@playwright/test'

declare const pointrix: any
declare const box: (left: number, top: number, css?: string, parent?: Element) => HTMLElement
declare const list: (letters: string, css?: string) => HTMLElement
declare const window: any

const SEEDS = Number(process.env.FUZZ_SEEDS ?? 300)
const FROM = Number(process.env.FUZZ_FROM ?? 1)
const VERBOSE = Number(process.env.FUZZ_VERBOSE ?? 0)
const PARTS = 3

/** Counts listeners, timers and frames, and runs the clock by hand. */
function instrument() {
  let now = 1000
  let next = 1
  const timers = new Map<number, { at: number; fn: (t: number) => void; frame: boolean }>()
  const w = window as any
  const live = new Set<object>()
  w.live = live
  w.timers = timers
  const add = EventTarget.prototype.addEventListener
  const remove = EventTarget.prototype.removeEventListener
  const manual: Array<{ t: any; type: string; fn: any; entry: object }> = []
  EventTarget.prototype.addEventListener = function (this: any, type: string, fn: any, o?: any) {
    if (w.recording && !o?.signal?.aborted) {
      const entry = { type, on: this?.constructor?.name }
      live.add(entry)
      if (o?.signal) add.call(o.signal, 'abort', () => live.delete(entry))
      else manual.push({ t: this, type, fn, entry })
    }
    return add.call(this, type, fn, o)
  }
  EventTarget.prototype.removeEventListener = function (this: any, type: string, fn: any, o?: any) {
    for (const m of manual) if (m.t === this && m.type === type && m.fn === fn) live.delete(m.entry)
    return remove.call(this, type, fn, o)
  }
  w.virtualise = () => {
    performance.now = () => now
    w.setTimeout = (fn: any, ms = 0) => (timers.set(next, { at: now + ms, fn, frame: false }), next++)
    w.clearTimeout = (id: number) => timers.delete(id)
    w.requestAnimationFrame = (fn: any) => (timers.set(next, { at: now + 16, fn, frame: true }), next++)
    w.cancelAnimationFrame = (id: number) => timers.delete(id)
    w.advance = (ms: number, onError: (e: unknown) => void) => {
      const until = now + ms
      for (;;) {
        let first: [number, { at: number; fn: (t: number) => void }] | undefined
        for (const e of timers) if (e[1].at <= until && (!first || e[1].at < first[1].at)) first = e
        if (!first) break
        timers.delete(first[0])
        now = Math.max(now, first[1].at)
        try {
          first[1].fn(now)
        } catch (e) {
          onError(e)
        }
      }
      now = until
    }
  }
}

interface Mode {
  reenter: boolean
  throws: boolean
}

async function run([seed, mode, verbose]: [number, Mode, number]): Promise<string[]> {
  let s = seed * 7919
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]
  const chance = (p: number) => rnd() < p
  const bad = new Set<string>()
  const trace: string[] = []
  const fail = (m: string) => {
    if (!bad.has(m)) trace.push(`!! ${m}`)
    bad.add(m)
  }
  const boom = 'user error'
  const check = (e: unknown) => {
    if ((e as Error)?.message !== boom) fail(`exception: ${(e as Error)?.message}`)
  }
  const onError = (e: ErrorEvent) => {
    e.preventDefault()
    check(e.error)
  }
  window.addEventListener('error', onError)
  window.recording = true
  const zones: any[] = []

  const outer = box(20, 20, 'width:300px;height:300px')
  const inner = box(40, 40, 'width:150px;height:150px', outer)
  const child = document.createElement('span')
  child.textContent = 'child'
  inner.append(child)
  const ul = list('ABC', 'position:absolute;left:400px;top:0;width:200px')
  const ul2 = list('XYZ', 'position:absolute;left:640px;top:0;width:200px')
  if (chance(0.3)) outer.append(ul)
  const zoneEl = box(200, 200, 'width:200px;height:200px;pointer-events:none')

  interface Tracked {
    name: string
    kind: string
    el: HTMLElement
    i: any
    dead: boolean
    /** Destroyed after the release, with the end still to come. */
    ending?: boolean
    open: Set<string>
    fired: number
    cancelledSince: boolean
  }
  const all: Tracked[] = []
  const thing = { x: 0, y: 0 }
  let finding = false
  let depth = 0
  let quiet = false

  const pointers = new Map<number, { x: number; y: number }>()
  // Input never nests: a release cannot come while another event is on its way.
  let dispatching = false
  const fire = (target: EventTarget, type: string, id: number, x: number, y: number) => {
    dispatching = true
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id,
        clientX: x,
        clientY: y,
        buttons: type === 'pointerup' ? 0 : 1,
        isPrimary: id === 1,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    )
    dispatching = false
  }
  const say = (m: string) => verbose && trace.push(`${'  '.repeat(depth)}${m}`)
  const guard = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      check(e)
    }
  }
  const up = (type = 'pointerup') => {
    const id = pick([...pointers.keys()])
    if (id === undefined) return
    const p = pointers.get(id)!
    pointers.delete(id)
    say(`${type} ${id}`)
    fire(document, type, id, p.x, p.y)
  }
  const api = (t: Tracked) => {
    const what = pick([
      'cancel',
      'cancel',
      'revert',
      'disable',
      'enable',
      'options',
      'destroy',
      'grab',
      'release',
      'reflow',
    ])
    say(`${t.name}.${what}()`)
    if (what === 'destroy' && !chance(0.4)) return
    guard(() => {
      if (what === 'cancel') t.i.cancel()
      else if (what === 'revert') t.i.cancel(true)
      else if (what === 'disable') t.i.enabled = false
      else if (what === 'enable') t.i.enabled = true
      else if (what === 'grab') {
        if (t.i.grab(t.kind === 'sort' ? t.el.children[0] : undefined)) t.i.moveBy(30, 40)
      } else if (what === 'release') t.i.release()
      else if (what === 'reflow') t.i.reflow()
      else if (what === 'options') t.i.updateOptions({ threshold: pick([0, 3]), holdDelay: pick([0, 0, 50]) })
      else {
        t.ending = t.open.has('drag') && !t.i.interacting
        t.i.destroy()
        t.dead = true
        t.open.clear()
      }
    })
    if (what === 'cancel' || what === 'revert' || what === 'disable') {
      if (depth === 0 && t.i.interacting) fail(`${t.kind}: interacting after cancel`)
    }
  }
  const reenter = () => {
    if (quiet || depth > 3) return
    if (mode.reenter && chance(0.15)) {
      depth++
      const k = rnd()
      if (k < 0.7) api(pick(all))
      else if (k < 0.85) {
        if (!dispatching) up()
      } else {
        say('escape')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      }
      depth--
    }
    if (mode.throws && chance(0.1)) {
      say('throw')
      throw new Error(boom)
    }
  }

  const make = (kind: string, el: HTMLElement) => {
    const t: Tracked = {
      name: `${kind}#${all.length}`,
      kind,
      el,
      i: null,
      dead: false,
      open: new Set(),
      fired: 0,
      cancelledSince: false,
    }
    const on = (channel: string, phase: string) => (e: any) => {
      say(`${t.name} ${channel} ${phase}${e?.cancelled ? ' cancelled' : ''}`)
      t.fired++
      // A drop that destroys its draggable, as one that unmounts a card does, is still followed by the end.
      const last = channel === 'drag' && phase === 'end' && t.ending
      if (last) t.ending = false
      if (t.dead && kind !== 'sort' && !last) fail(`${kind}: ${channel} ${phase} after destroy`)
      const open = t.open.has(channel)
      if (phase === 'start') {
        if (open) fail(`${kind}: ${channel} started twice`)
        t.open.add(channel)
      } else if (phase === 'end') {
        if (!open && !t.dead) fail(`${kind}: ${channel} ended without a start`)
        t.open.delete(channel)
      } else if (phase === 'move' && !open && !t.dead) fail(`${kind}: ${channel} moved outside an interaction`)
      if (phase !== 'end' && e?.cancelled) fail(`${kind}: ${channel} ${phase} is cancelled`)
      reenter()
    }
    const o: any = {
      threshold: pick([undefined, 0, 3]),
      holdDelay: chance(0.2) ? 50 : 0,
      onStart: on('base', 'start'),
      onMove: on('base', 'move'),
      onEnd: on('base', 'end'),
      onTap: on('tap', 'tap'),
      onDoubleTap: on('tap', 'double'),
      onHold: chance(0.5) ? on('hold', 'hold') : undefined,
    }
    const shaping = [
      () => pointrix.autoScroll(),
      () => pointrix.spring(),
      () => pointrix.stops({ x: [0, 100], y: [0, 100], onStop: () => say('stop') }),
      () => pointrix.solid({ obstacles: () => [zoneEl], onHit: () => say('hit') }),
      () => pointrix.along({ path: (t: number) => ({ x: t * 200, y: t * 90 }) }),
      () => pointrix.when((e: any) => e.shiftKey, pointrix.straight()),
    ]
    const modifiers = chance(0.4) ? [pick(shaping)()] : undefined
    const preview = () => (chance(0.3) ? pointrix.overlay({ drop: null }) : undefined)
    t.i =
      kind === 'pointrix'
        ? new pointrix.Pointrix(el, o)
        : kind === 'drag'
          ? pointrix.draggable(el, {
              ...o,
              modifiers,
              droppable: chance(0.7),
              into: chance(0.4) ? pointrix.lists('g') : undefined,
              overlay: preview(),
              render: chance(0.1) ? () => {} : undefined,
              startAxis: chance(0.1) ? pick(['x', 'y']) : undefined,
              data: 1,
              dragClass: 'held',
              momentum: chance(0.4),
              onDragStart: on('drag', 'start'),
              onDragMove: on('drag', 'move'),
              onDragEnd: on('drag', 'end'),
              onDragSettle: on('settle', 'settle'),
            })
          : kind === 'resize'
            ? pointrix.resizable(el, {
                ...o,
                handleSize: 60,
                momentum: chance(0.3),
                modifiers,
                onResizeStart: on('resize', 'start'),
                onResizeMove: on('resize', 'move'),
                onResizeEnd: on('resize', 'end'),
              })
            : kind === 'gesture'
              ? pointrix.gesturable(el, {
                  ...o,
                  holdDelay: 0,
                  trackpad: true,
                  onGestureStart: on('gesture', 'start'),
                  onGestureMove: on('gesture', 'move'),
                  onGestureEnd: on('gesture', 'end'),
                })
              : kind === 'rotate'
                ? pointrix.rotatable(el, {
                    ...o,
                    handle: chance(0.5) ? 'span' : undefined,
                    snap: chance(0.3) ? 15 : undefined,
                    onRotateStart: on('rotate', 'start'),
                    onRotateMove: on('rotate', 'move'),
                    onRotateEnd: on('rotate', 'end'),
                  })
                : kind === 'select'
                  ? pointrix.selectable(el, { ...o, items: 'span', onSelect: on('select', 'select') })
                  : kind === 'canvas'
                    ? pointrix.canvasDrag(el, {
                        threshold: o.threshold,
                        holdDelay: o.holdDelay,
                        momentum: chance(0.4),
                        pick: () => (finding || chance(0.8) ? thing : null),
                        render: ({ x, y }: any) => Object.assign(thing, { x, y }),
                        onDragStart: on('drag', 'start'),
                        onDragMove: on('drag', 'move'),
                        onDragEnd: on('drag', 'end'),
                      })
                    : pointrix.sortable(el, {
                        threshold: o.threshold,
                        holdDelay: o.holdDelay,
                        group: 'g',
                        droppable: chance(0.5),
                        overlay: preview(),
                        swap: chance(0.2),
                        onSortStart: on('sort', 'begin'),
                        onSort: on('sort', 'sort'),
                        onSortEnd: on('sort', 'done'),
                        onSortCancel: on('sort', 'undone'),
                        onAdd: on('sort', 'add'),
                        onRemove: on('sort', 'remove'),
                      })
    all.push(t)
  }
  for (const el of [outer, inner]) {
    for (const kind of ['pointrix', 'drag', 'resize', 'gesture', 'rotate', 'select', 'canvas'])
      if (chance(['drag', 'resize', 'gesture'].includes(kind) ? 0.5 : 0.25)) make(kind, el)
  }
  if (chance(0.5)) make('drag', outer)
  make('sort', ul)
  make('sort', ul2)
  if (chance(0.3)) make('drag', ul)
  if (chance(0.3)) make('drag', ul.children[0] as HTMLElement)
  const zoneCallback = (name: string) => (e: any) => {
    say(`zone ${name}`)
    if (name === 'drop' && e.dragEvent?.cancelled) fail('a cancelled drag dropped')
    if (chance(0.1)) e.reject()
    reenter()
  }
  for (const overlap of ['pointer', 0.2] as const) {
    zones.push(
      pointrix.dropzone(zoneEl, {
        overlap,
        onActivate: zoneCallback('activate'),
        onDeactivate: zoneCallback('deactivate'),
        onDragEnter: zoneCallback('enter'),
        onDragLeave: zoneCallback('leave'),
        onDragOver: zoneCallback('over'),
        onDrop: zoneCallback('drop'),
      }),
    )
  }
  const limit = chance(0.2) ? 1 : 0
  pointrix.setMaxInteractions(limit)

  const targets = [outer, inner, child, ...ul.children, ...ul2.children] as HTMLElement[]
  const settle = () => {
    quiet = true
    while (pointers.size) up()
    const focused = document.activeElement as HTMLElement | null
    focused?.blur()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    for (const t of all) if (t.kind === 'sort' && t.i._sort) guard(() => t.i.cancel())
    window.advance(30000, check)
    if (pointrix.getActiveInteractionCount() !== 0) fail(`count is ${pointrix.getActiveInteractionCount()} at rest`)
    for (const t of all) {
      if (t.i.interacting || t.i._active) fail(`${t.kind}: interacting at rest`)
      if (t.i._pointers.length) fail(`${t.kind}: still tracks a pointer at rest`)
      for (const c of t.open) fail(`${t.kind}: ${c} never ended`)
    }
    if (pointrix.DropzoneManager.getActiveZones().length) fail('a zone is active at rest')
    if (window.timers.size) fail('timer or frame at rest')
    if (document.querySelector('.pointrix-overlay')) fail('a copy is left at rest')
    if (document.querySelector('.sortable-placeholder')) fail('a placeholder is left at rest')
    if (document.querySelector('body > div[aria-hidden]')) fail('a selection box is left at rest')
    if (document.querySelector('.held')) fail('dragClass is left at rest')
    quiet = false
  }

  for (let round = 0; round < 6; round++) {
    for (let n = 0; n < 40; n++) {
      // Real events come in tasks of their own.
      await Promise.resolve()
      const k = rnd()
      if (k < 0.2) {
        const id = pick([1, 2, 3])
        if (pointers.has(id)) continue
        const target = pick(targets)
        if (!target.isConnected) continue
        const r = target.getBoundingClientRect()
        const p = { x: r.left + rnd() * r.width, y: r.top + rnd() * r.height }
        pointers.set(id, p)
        say(`down ${id} on ${target.id || targets.indexOf(target)}`)
        fire(target, 'pointerdown', id, p.x, p.y)
      } else if (k < 0.55) {
        const id = pick([...pointers.keys()])
        if (id === undefined) continue
        const p = pointers.get(id)!
        p.x += (rnd() - 0.5) * 120
        p.y += (rnd() - 0.5) * 120
        say(`move ${id}`)
        fire(document, 'pointermove', id, p.x, p.y)
      } else if (k < 0.63) up()
      else if (k < 0.66) up('pointercancel')
      else if (k < 0.8) {
        say('advance')
        window.advance(pick([16, 16, 60, 700]), check)
      } else if (k < 0.86) {
        const target = pick(targets)
        if (!target.isConnected) continue
        if (chance(0.5)) target.focus()
        const key = pick([' ', 'Enter', 'ArrowDown', 'ArrowRight', 'Escape', 'Escape'])
        say(`key ${key}`)
        target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      } else if (k < 0.89) {
        say('wheel')
        inner.dispatchEvent(new WheelEvent('wheel', { deltaY: 5, ctrlKey: true, bubbles: true, cancelable: true }))
      } else if (k < 0.98) api(pick(all))
      else if (chance(0.3)) {
        const el = pick(targets)
        say('remove element')
        guard(() => el.remove())
      }
    }
    settle()
  }
  quiet = true
  // Whatever happened, everything must still work.
  pointrix.setMaxInteractions(0)
  finding = true
  for (const t of all) {
    if (t.dead || t.kind === 'sort' || !t.el.isConnected) continue
    t.i.enabled = true
    t.i.updateOptions({ holdDelay: 0, threshold: 0, ...(t.kind === 'rotate' && { handle: undefined }) })
    const was = t.fired
    const r = t.el.getBoundingClientRect()
    for (const other of all) if (other !== t && !other.dead && other.el === t.el) other.i.enabled = false
    const ids = t.kind === 'gesture' ? [11, 12] : [11]
    for (const id of ids) fire(t.el, 'pointerdown', id, r.left + 5 + id, r.top + 5)
    for (const id of ids) fire(document, 'pointermove', id, r.left + 5 + id * 4, r.top + 9)
    window.advance(40, check)
    for (const id of ids) fire(document, 'pointerup', id, r.left + 5 + id * 4, r.top + 9)
    window.advance(10000, check)
    if (t.fired < was + 3) fail(`${t.kind}: dead at the end`)
    for (const other of all) if (!other.dead) other.i.enabled = true
  }
  // Destroy in the middle of whatever is going on.
  quiet = false
  for (const target of targets) if (target.isConnected) fire(target, 'pointerdown', 20 + targets.indexOf(target), 0, 0)
  for (let i = 20; i < 30; i++) fire(document, 'pointermove', i, 90, 90)
  quiet = true
  for (const t of all) {
    guard(() => t.i.destroy())
    t.dead = true
  }
  for (const z of zones) z.destroy()
  for (let i = 20; i < 30; i++) fire(document, 'pointerup', i, 90, 90)
  const running = [...window.timers.values()].map((t: any) => (t.frame ? 'frame' : 'timer'))
  window.advance(60, check)
  if (window.timers.size) fail(`survives destroy: ${running}`)
  window.advance(5000, check)
  window.recording = false
  if (pointrix.getActiveInteractionCount() !== 0) fail('count after destroy')
  for (const l of window.live)
    if (l.type !== 'error' && l.on !== 'HTMLButtonElement') fail(`listener survives destroy: ${l.type} on ${l.on}`)
  window.live.clear()
  window.removeEventListener('error', onError)
  outer.remove()
  ul.remove()
  ul2.remove()
  zoneEl.remove()
  return verbose ? trace : [...bad]
}

for (const [name, mode] of [
  ['from outside', { reenter: false, throws: false }],
  ['from inside callbacks', { reenter: true, throws: false }],
  ['with callbacks that throw', { reenter: true, throws: true }],
] as const) {
  // In parts, so that each has time enough on a slow machine.
  for (let part = 0; part < PARTS; part++)
    test(`random sequences ${name} leave nothing behind, part ${part + 1}`, async ({ page }) => {
      test.setTimeout(80_000)
      await page.addInitScript(instrument)
      await page.goto('/e2e/blank.html')
      await page.waitForFunction(() => window.ready)
      await page.evaluate(() => window.virtualise())
      const found: Record<string, number[]> = {}
      if (VERBOSE) console.log((await page.evaluate(run, [VERBOSE, mode, 1])).join('\n'))
      else {
        for (let seed = FROM + part; seed < FROM + SEEDS; seed += PARTS) {
          for (const m of await page.evaluate(run, [seed, mode, 0] as [number, Mode, number]))
            (found[m] ??= []).push(seed)
        }
        expect(Object.entries(found).map(([m, seeds]) => `${m} (${seeds.length}, first ${seeds[0]})`)).toEqual([])
      }
    })
}
