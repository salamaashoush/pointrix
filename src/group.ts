// Moving, resizing and turning several elements as one, by a frame around them

import type { Arranger, Bounds } from './arrange'
import { find, keyAction, listen, stop } from './dom'
import { Draggable } from './drag'
import type { DragOptions } from './drag'
import type { InteractionEvent } from './nano'
import { Resizable } from './resize'
import type { ResizeOptions } from './resize'
import type { Scene } from './scene'
import type { Selectable, Unit } from './select'
import { Rotatable } from './rotate'
import type { RotateOptions } from './rotate'
import { extraOf, originOf, readAngle, readWritten, sizeOf, turned, writePlacement } from './space'
import type { Placement } from './space'
import type { Point } from './types'

/** The box of one thing, before it is turned around its centre by `angle`. */
export interface GroupItem<T = HTMLElement> {
  item: T
  /** The position, as a `Draggable` has it. */
  x: number
  y: number
  width: number
  height: number
  angle: number
  /** Pulled over to the other side, so that it should be shown mirrored. With `resize: { invert: 'reposition' }`. */
  flipX?: boolean
  flipY?: boolean
}

type Kind = 'move' | 'resize' | 'rotate' | 'arrange'

/** `arrange()` causes one as well, without a pointer. */
export interface GroupEvent<T = HTMLElement> extends Partial<InteractionEvent> {
  kind: Kind
  items: Array<GroupItem<T>>
  /** The angles that groups have now, those inside of others too. For the `angle` option. */
  groups: Array<{ group: Unit; angle: number }>
}

export interface GroupOptions<T extends object = HTMLElement> {
  /**
   * Goes around whatever is chosen, and keeps up with that by itself. Dragging any of the chosen things moves all
   * of them, as one box: grids, alignment lines and limits in `drag` count for that box.
   */
  selection?: Selectable<T>
  /** What belongs to it, without a `selection`. Asked at `refresh()`. */
  items?: () => Iterable<T>
  /** Where the items are, when they are drawn and not elements. Known already with a `selection`. */
  scene?: Scene<T>
  /**
   * How a group of the `selection` lies, in degrees. The frame then lies the same way, close around it, and its
   * sides are resized along that. Keep it with your data from `groups` in the events. Without it, and around
   * several things that are no group, the frame is always level.
   */
  angle?: (group: Unit) => number | undefined
  /** Those that keep their size when the frame is resized, and only go along, such as text or icons. */
  keepSize?: (item: T) => boolean
  /** No item gets smaller than this by resizing the frame (default 1). */
  minItem?: number
  /** Moving by the frame, and by the items of a `selection` (default true). */
  drag?: boolean | DragOptions
  /** Resizing by its sides, or by handles in it (default true). */
  resize?: boolean | ResizeOptions
  /** Turning by a handle in it: `{ handle: '.knob' }`. */
  rotate?: RotateOptions
  /** Show an item yourself. It is then not touched. */
  render?: (item: GroupItem<T>) => void
  onGroupStart?: (event: GroupEvent<T>) => void
  onGroupMove?: (event: GroupEvent<T>) => void
  onGroupEnd?: (event: GroupEvent<T>) => void
}

/** Where a box is in the element that holds it, and how it lies there. */
interface Shape {
  centre: Point
  width: number
  height: number
  angle: number
}

interface Member<T = HTMLElement> extends Shape {
  item: T
  place: Placement
  outer: boolean
  origin: Point
  offset: Point
  /** What borders and padding add to the width that is set. */
  extra: Point
}

const rotation = (angle: number) => {
  const a = (angle * Math.PI) / 180
  return { a: Math.cos(a), b: Math.sin(a), c: -Math.sin(a), d: Math.cos(a) } as DOMMatrix
}

function read(element: HTMLElement): Member {
  const place: Placement = { x: 0, y: 0, rest: '' }
  const { angle, outer } = readAngle(element, place)
  const { offsetLeft, offsetTop } = element
  const style = getComputedStyle(element)
  const { x: width, y: height } = sizeOf(element, style)
  const origin = originOf(element)
  const offset = { x: offsetLeft, y: offsetTop }
  const by = turned(rotation(angle), (0.5 - origin.x) * width, (0.5 - origin.y) * height)
  return {
    item: element,
    place,
    outer,
    origin,
    offset,
    width,
    height,
    angle,
    extra: extraOf(style),
    centre: {
      x: offset.x + place.x + origin.x * width + by.x,
      y: offset.y + place.y + origin.y * height + by.y,
    },
  }
}

/** The position that puts the centre of a member where it should be. */
function positionOf(m: Member<unknown>, { centre, width, height, angle }: Shape): Point {
  const by = turned(rotation(angle), (0.5 - m.origin.x) * width, (0.5 - m.origin.y) * height)
  return {
    x: centre.x - by.x - m.origin.x * width - m.offset.x,
    y: centre.y - by.y - m.origin.y * height - m.offset.y,
  }
}

const round = (n: number) => +n.toFixed(3)

function write(m: Member, shape: Shape): GroupItem {
  const { item, place, outer, extra } = m
  const { x, y } = positionOf(m, shape)
  item.style.width = `${round(shape.width - extra.x)}px`
  item.style.height = `${round(shape.height - extra.y)}px`
  if (outer) item.style.rotate = 'none'
  writePlacement(item, { x: round(x), y: round(y), rest: ` rotate(${round(shape.angle)}deg)${place.rest}` })
  return { item, x, y, width: shape.width, height: shape.height, angle: shape.angle }
}

/** The same for something drawn, which knows its own box. */
function readDrawn<T extends object>(item: T, from: Scene<T>): Member<T> {
  const { x, y, width, height, angle = 0 } = from.box(item)
  return {
    item,
    place: { x, y, rest: '' },
    outer: false,
    origin: { x: 0.5, y: 0.5 },
    offset: { x: 0, y: 0 },
    extra: { x: 0, y: 0 },
    width,
    height,
    angle,
    centre: { x: x + width / 2, y: y + height / 2 },
  }
}

/** The box around something turned. */
function boundsOf({ centre, width, height, angle }: Shape): Bounds {
  const { a, b } = rotation(angle)
  const w = Math.abs(a) * width + Math.abs(b) * height
  const h = Math.abs(b) * width + Math.abs(a) * height
  return { x: centre.x - w / 2, y: centre.y - h / 2, width: w, height: h }
}

/** The box around several boxes. */
function unite(boxes: Bounds[]): Bounds {
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x
  return { x, y, width, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}

/**
 * The frame has to be in the same positioned element as what it goes around, and all of them absolutely
 * positioned. It gets the box around them, and what is done to it is done to them. For things that are drawn,
 * it is in an element that lies over the drawing and has the same coordinates.
 */
export class Group<T extends object = HTMLElement> {
  readonly element: HTMLElement
  drag: Draggable | null = null
  resize: Resizable | null = null
  rotate: Rotatable | null = null
  _group: GroupOptions<T>
  _members: Array<Member<T>> = []
  _start: Member | undefined
  _easing = false
  /** The groups that are chosen as a whole, and how they lay at the start. */
  _tilts: Array<[group: Unit, angle: number]> = []
  _following: (() => void) | undefined

  constructor(frame: HTMLElement, options: GroupOptions<T>) {
    this.element = frame
    this._group = { ...options }
    Object.assign(frame.style, { position: 'absolute', left: '0', top: '0', margin: '0', boxSizing: 'border-box' })
    this._build()
    this._attach()
    this.refresh()
  }

  get interacting(): boolean {
    return !!this._start
  }

  _build(): void {
    for (const it of [this.drag, this.resize, this.rotate]) it?.destroy()
    this.drag = this.resize = this.rotate = null
    const { drag = true, resize = true, rotate } = this._group
    const el = this.element
    if (drag) {
      const own: DragOptions = drag === true ? {} : drag
      this.drag = new Draggable(el, {
        ...own,
        onDragStart: (e) => (this._begin(e, 'move'), own.onDragStart?.(e)),
        onDragMove: (e) => (this._follow(e, 'move'), own.onDragMove?.(e)),
        onDragEnd: (e) => (this._finish(e, 'move'), own.onDragEnd?.(e)),
        onDragSettle: (p) => (this._ease(''), own.onDragSettle?.(p)),
      })
    }
    if (resize) {
      const own: ResizeOptions = resize === true ? {} : resize
      this.resize = new Resizable(el, {
        minWidth: 1,
        minHeight: 1,
        ...own,
        onResizeStart: (e) => (this._begin(e, 'resize'), own.onResizeStart?.(e)),
        onResizeMove: (e) => (this._follow(e, 'resize'), own.onResizeMove?.(e)),
        onResizeEnd: (e) => (this._finish(e, 'resize'), own.onResizeEnd?.(e)),
      })
    }
    if (rotate) {
      this.rotate = new Rotatable(el, {
        ...rotate,
        onRotateStart: (e) => (this._begin(e, 'rotate'), rotate.onRotateStart?.(e)),
        onRotateMove: (e) => (this._follow(e, 'rotate'), rotate.onRotateMove?.(e)),
        onRotateEnd: (e) => (this._finish(e, 'rotate'), rotate.onRotateEnd?.(e)),
      })
    }
  }

  _look(item: T): Member<T> {
    const scene = this._scene
    return scene ? readDrawn(item, scene) : (read(item as unknown as HTMLElement) as unknown as Member<T>)
  }

  _put(m: Member<T>, shape: Shape): GroupItem<T> {
    const { render } = this._group
    const scene = this._scene
    if (!render && !scene) return write(m as unknown as Member, shape) as unknown as GroupItem<T>
    const { width, height, angle } = shape
    const item = { item: m.item, ...positionOf(m, shape), width, height, angle }
    if (render) render(item)
    else scene!.place(m.item, item)
    return item
  }

  /** Those that are still there. */
  _again(): Array<Member<T>> {
    const scene = this._scene
    return this._members
      .filter(({ item }) => scene || (item as unknown as HTMLElement).isConnected)
      .map(({ item }) => this._look(item))
  }

  /** Line up or spread out the items: `arrange(align('left'))`, `arrange(distribute('x'))`. */
  arrange(how: Arranger): void {
    if (this._start || !this._members.length) return
    const members = this._again()
    this._findTilts()
    const tell = (name: 'onGroupStart' | 'onGroupMove' | 'onGroupEnd', items: Array<GroupItem<T>>) =>
      this._group[name]?.(this._toEvent({ kind: 'arrange' }, items))
    tell('onGroupStart', members.map(this._itemOf))
    // A group among the chosen things counts as one.
    const { selection } = this._group
    const units = selection?._select.parent ? selection.units : members.map((m) => m.item)
    const unitOf = members.map((m) => {
      const path = selection?._path(m.item) ?? [m.item]
      return units.findIndex((u) => path.includes(u))
    })
    const boxes = units.map((_, i) => unite(members.filter((_m, k) => unitOf[k] === i).map(boundsOf)))
    const moves = how(boxes)
    const items = members.map((m, i) => {
      const { x, y } = moves[unitOf[i]] ?? { x: 0, y: 0 }
      return this._put(m, { ...m, centre: { x: m.centre.x + x, y: m.centre.y + y } })
    })
    this.refresh()
    tell('onGroupMove', items)
    tell('onGroupEnd', items)
  }

  _attach(): void {
    this._following?.()
    this._following = undefined
    const { selection } = this._group
    if (!selection) return
    const refresh = () => this.refresh()
    selection._followers.add(refresh)
    selection._over.add(this.element)
    // After the selection has taken in what was pressed, and before anything around the items hears of it.
    const presses = listen(
      selection._element,
      { pointerdown: (e) => selection.enabled && !e.button && selection._itemAt(e) && this.drag?._adopt(e) },
      { capture: true },
    )
    const keys = listen(selection._element, { keydown: (e) => this._nudge(e, selection) })
    this._following = () => {
      keys.abort()
      selection._followers.delete(refresh)
      selection._over.delete(this.element)
      presses.abort()
    }
  }

  /** Arrows on anything that is chosen move all of it, as one step each. */
  _nudge(e: KeyboardEvent, selection: Selectable<T>): void {
    const { drag = true } = this._group
    const keyboard = typeof drag === 'object' ? (drag.keyboard ?? drag.aria !== false) : drag
    const step = keyboard && !this._start && keyAction(e, keyboard)
    const item = selection._focused(e)
    if (!Array.isArray(step) || !item || !selection._chosen.has(item) || !this.drag?.grab()) return
    stop(e)
    const { step: small = 10, largeStep = small * 5 } = keyboard === true ? {} : keyboard || {}
    const far = e.shiftKey ? largeStep : small
    const { scaleX, scaleY } = this.drag._space
    this.drag.moveBy(step[0] * far * scaleX, step[1] * far * scaleY)
    this.drag.release()
  }

  get _scene(): Scene<T> | undefined {
    const { scene, selection } = this._group
    const items = selection?._select.items
    return scene ?? (typeof items === 'object' ? items : undefined)
  }

  /** Put the frame around the items again, after others were chosen or something else moved them. */
  refresh(): void {
    if (this._start) return
    this._ease('')
    const all = Array.from(this._group.selection?.selected ?? this._group.items?.() ?? [], (item) => this._look(item))
    this._members = all
    const { element: frame } = this
    frame.hidden = !all.length
    if (!all.length) return
    let shape: Shape = all[0]
    if (all.length > 1) {
      const angle = this._tilt()
      // As if the page were turned back, where the box is a level one.
      const back = rotation(-angle)
      const { x, y, width, height } = unite(
        all.map((m) => boundsOf({ ...m, centre: turned(back, m.centre.x, m.centre.y), angle: m.angle - angle })),
      )
      shape = { centre: turned(rotation(angle), x + width / 2, y + height / 2), width, height, angle }
    }
    this.rotate?.setPivot(0.5, 0.5)
    const me = read(frame)
    write({ ...me, place: { x: 0, y: 0, rest: '' }, extra: { x: 0, y: 0 } }, shape)
  }

  /** How the frame lies, which only a group that is chosen alone decides. */
  _tilt(): number {
    const { selection, angle } = this._group
    if (!angle || !selection?._select.parent) return 0
    const [unit, more] = selection.units
    return (more === undefined && unit !== undefined && angle(unit as Unit)) || 0
  }

  _findTilts(): void {
    const { selection, angle } = this._group
    const found = new Set<Unit>()
    this._tilts = []
    if (!angle || !selection?._select.parent) return
    for (const { item } of this._members) for (const unit of selection._path(item).slice(1)) found.add(unit as Unit)
    for (const unit of found)
      if (selection._leaves(unit).every((it) => selection._chosen.has(it))) this._tilts.push([unit, angle(unit) ?? 0])
  }

  /** Turn all of it to an angle, as a field for it would. */
  setAngle(angle: number): void {
    if (this._start || !this.rotate || !this._members.length) return
    this._members = this._again()
    this._findTilts()
    this._start = read(this.element)
    this._tell('onGroupStart', { kind: 'rotate' }, this._members.map(this._itemOf))
    this.rotate.setAngle(angle)
    const items = this._apply('rotate')
    this._tell('onGroupMove', { kind: 'rotate' }, items)
    const end = this._toEvent({ kind: 'rotate' }, items)
    this._start = undefined
    this._group.onGroupEnd?.(end)
    this.refresh()
  }

  _begin(e: InteractionEvent, kind: Kind): void {
    this._ease('')
    this._members = this._again()
    this._findTilts()
    this._start = read(this.element)
    if (kind === 'resize') this._guard()
    this._tell('onGroupStart', { ...e, kind }, this._members.map(this._itemOf))
  }

  _itemOf = (m: Member<T>): GroupItem<T> => {
    const { item, width, height, angle } = m
    return { item, ...positionOf(m, m), width, height, angle }
  }

  /** Stop where the smallest of the items would get too small. */
  _guard(): void {
    const { resize, keepSize, minItem = 1 } = this._group
    const own: ResizeOptions = typeof resize === 'object' ? resize : {}
    const { width, height, angle } = this._start!
    let [across, down] = [Infinity, Infinity]
    for (const m of this._members) {
      if (keepSize?.(m.item)) continue
      const b = boundsOf({ ...m, angle: m.angle - angle })
      across = Math.min(across, b.width)
      down = Math.min(down, b.height)
    }
    Object.assign(this.resize!._resize, {
      minWidth: Math.max(own.minWidth ?? 1, (width * minItem) / across),
      minHeight: Math.max(own.minHeight ?? 1, (height * minItem) / down),
    })
  }

  /** Do to the items what was done to the frame since the start. */
  _apply(kind: Kind): Array<GroupItem<T>> {
    const from = this._start!
    const now = this._now()
    const wider = now.width / (from.width || 1)
    const higher = now.height / (from.height || 1)
    const back = rotation(-from.angle)
    const on = rotation(now.angle)
    const flip = (kind === 'resize' && this.resize?._flipped) || { x: false, y: false }
    const [sx, sy] = [flip.x ? -1 : 1, flip.y ? -1 : 1]
    return this._members.map((m) => {
      const p = turned(back, m.centre.x - from.centre.x, m.centre.y - from.centre.y)
      const q = turned(on, p.x * wider * sx, p.y * higher * sy)
      // Turned items cannot lean, so each side grows by how much it lies in either direction.
      const own = m.angle - from.angle
      const { a, b } = rotation(own)
      const kept = this._group.keepSize?.(m.item)
      const shape: Shape = {
        centre: { x: now.centre.x + q.x, y: now.centre.y + q.y },
        width: kept ? m.width : m.width * Math.hypot(wider * a, higher * b),
        height: kept ? m.height : m.height * Math.hypot(wider * b, higher * a),
        // In a mirror it leans the other way.
        angle: now.angle + own * sx * sy,
      }
      const item = this._put(m, shape)
      if (flip.x) item.flipX = true
      if (flip.y) item.flipY = true
      return item
    })
  }

  /** The frame as it was written last, which costs no layout. While it glides somewhere, it is there already. */
  _now(): Shape {
    const el = this.element
    const place: Placement = { x: 0, y: 0, rest: '' }
    readWritten(el, place)
    const angle = parseFloat(/^ rotate\((\S+)deg\)/.exec(place.rest)?.[1] ?? '0')
    const { offset } = this._start!
    const { x, y } = this.rotate?.getPivot() ?? this._start!.origin
    const width = parseFloat(el.style.width)
    const height = parseFloat(el.style.height)
    const by = turned(rotation(angle), (0.5 - x) * width, (0.5 - y) * height)
    return {
      centre: { x: offset.x + place.x + x * width + by.x, y: offset.y + place.y + y * height + by.y },
      width,
      height,
      angle,
    }
  }

  _follow(e: InteractionEvent, kind: Kind): void {
    if (!this._start) return
    const items = this._apply(kind)
    this._tell('onGroupMove', { ...e, kind }, items)
  }

  _finish(e: InteractionEvent, kind: Kind): void {
    if (!this._start) return
    // The frame may glide to where a modifier or Escape sent it.
    if (kind === 'move') this._ease(this.element.style.transition)
    const items = this._apply(kind)
    const event = this._toEvent({ ...e, kind }, items)
    this._start = undefined
    this._group.onGroupEnd?.(event)
  }

  _ease(transition: string): void {
    if (!transition && !this._easing) return
    this._easing = !!transition
    if (this._group.render || this._scene) return
    for (const { item } of this._members) (item as unknown as HTMLElement).style.transition = transition
  }

  _toEvent(from: Partial<InteractionEvent> & { kind: Kind }, items: Array<GroupItem<T>>): GroupEvent<T> {
    const start = this._start?.angle ?? 0
    const now = this._start ? this._now().angle : 0
    const { x, y } = (from.kind === 'resize' && this.resize?._flipped) || { x: false, y: false }
    const mirrored = x !== y ? -1 : 1
    // Those inside lie to the frame as before, or the other way round in a mirror.
    const groups = this._tilts.map(([unit, angle]) => ({ group: unit, angle: now + (angle - start) * mirrored }))
    return { ...from, items, groups }
  }

  _tell(
    name: 'onGroupStart' | 'onGroupMove',
    from: Partial<InteractionEvent> & { kind: Kind },
    items: Array<GroupItem<T>>,
  ) {
    this._group[name]?.(this._toEvent(from, items))
  }

  updateOptions(partial: Partial<GroupOptions<T>>): void {
    Object.assign(this._group, partial)
    if ('drag' in partial || 'resize' in partial || 'rotate' in partial) this._build()
    if ('selection' in partial) this._attach()
    if ('items' in partial || 'selection' in partial) this.refresh()
  }

  destroy(): void {
    this._ease('')
    this._following?.()
    for (const it of [this.drag, this.resize, this.rotate]) it?.destroy()
    this._start = undefined
    this._members = []
  }
}

/** Move, resize and turn several elements as one. The frame is an element of yours, with the handles in it. */
export function group<T extends object = HTMLElement>(frame: HTMLElement | string, options: GroupOptions<T>): Group<T> {
  return new Group(find(frame), options)
}

export default group
