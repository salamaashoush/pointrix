// Moving, resizing and turning several elements as one, by a frame around them

import type { Arranger, Bounds } from './arrange'
import { find } from './dom'
import { Draggable } from './drag'
import type { DragOptions } from './drag'
import type { InteractionEvent } from './nano'
import { Resizable } from './resize'
import type { ResizeOptions } from './resize'
import type { Scene } from './scene'
import { Rotatable } from './rotate'
import type { RotateOptions } from './rotate'
import { extraOf, originOf, readAngle, sizeOf, turned, writePlacement } from './space'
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
}

type Kind = 'move' | 'resize' | 'rotate' | 'arrange'

/** `arrange()` causes one as well, without a pointer. */
export interface GroupEvent<T = HTMLElement> extends Partial<InteractionEvent> {
  kind: Kind
  items: Array<GroupItem<T>>
}

export interface GroupOptions<T extends object = HTMLElement> {
  /** What belongs to it. Asked at `refresh()`. */
  items: () => Iterable<T>
  /** Where the items are, when they are drawn and not elements. */
  scene?: Scene<T>
  /** Moving by the frame (default true). */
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

  constructor(frame: HTMLElement, options: GroupOptions<T>) {
    this.element = frame
    this._group = { ...options }
    Object.assign(frame.style, { position: 'absolute', left: '0', top: '0', margin: '0', boxSizing: 'border-box' })
    this._build()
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
    const { scene } = this._group
    return scene ? readDrawn(item, scene) : (read(item as unknown as HTMLElement) as unknown as Member<T>)
  }

  _put(m: Member<T>, shape: Shape): GroupItem<T> {
    const { render, scene } = this._group
    if (!render && !scene) return write(m as unknown as Member, shape) as unknown as GroupItem<T>
    const { width, height, angle } = shape
    const item = { item: m.item, ...positionOf(m, shape), width, height, angle }
    if (render) render(item)
    else scene!.place(m.item, item)
    return item
  }

  /** Those that are still there. */
  _again(): Array<Member<T>> {
    const { scene } = this._group
    return this._members
      .filter(({ item }) => scene || (item as unknown as HTMLElement).isConnected)
      .map(({ item }) => this._look(item))
  }

  /** Line up or spread out the items: `arrange(align('left'))`, `arrange(distribute('x'))`. */
  arrange(how: Arranger): void {
    if (this._start || !this._members.length) return
    const members = this._again()
    const tell = (name: 'onGroupStart' | 'onGroupMove' | 'onGroupEnd', items: Array<GroupItem<T>>) =>
      this._group[name]?.({ kind: 'arrange', items })
    tell('onGroupStart', members.map(this._itemOf))
    const moves = how(members.map(boundsOf))
    const items = members.map((m, i) =>
      this._put(m, { ...m, centre: { x: m.centre.x + moves[i].x, y: m.centre.y + moves[i].y } }),
    )
    this.refresh()
    tell('onGroupMove', items)
    tell('onGroupEnd', items)
  }

  /** Put the frame around the items again, after others were chosen or something else moved them. */
  refresh(): void {
    if (this._start) return
    this._ease('')
    const all = Array.from(this._group.items(), (item) => this._look(item))
    this._members = all
    const { element: frame } = this
    frame.hidden = !all.length
    if (!all.length) return
    let shape: Shape = all[0]
    if (all.length > 1) {
      const boxes = all.map(boundsOf)
      const [left, top] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
      const width = Math.max(...boxes.map((b) => b.x + b.width)) - left
      const height = Math.max(...boxes.map((b) => b.y + b.height)) - top
      shape = { centre: { x: left + width / 2, y: top + height / 2 }, width, height, angle: 0 }
    }
    this.rotate?.setPivot(0.5, 0.5)
    const me = read(frame)
    write({ ...me, place: { x: 0, y: 0, rest: '' }, extra: { x: 0, y: 0 } }, shape)
  }

  _begin(e: InteractionEvent, kind: Kind): void {
    this._ease('')
    this._members = this._again()
    this._start = read(this.element)
    this._group.onGroupStart?.(this._toEvent(e, kind, this._members.map(this._itemOf)))
  }

  _itemOf = (m: Member<T>): GroupItem<T> => {
    const { item, width, height, angle } = m
    return { item, ...positionOf(m, m), width, height, angle }
  }

  /** Do to the items what was done to the frame since the start. */
  _apply(): Array<GroupItem<T>> {
    const from = this._start!
    const now = this._now()
    const wider = now.width / (from.width || 1)
    const higher = now.height / (from.height || 1)
    const back = rotation(-from.angle)
    const on = rotation(now.angle)
    return this._members.map((m) => {
      const p = turned(back, m.centre.x - from.centre.x, m.centre.y - from.centre.y)
      const q = turned(on, p.x * wider, p.y * higher)
      // Turned items cannot lean, so each side grows by how much it lies in either direction.
      const { a, b } = rotation(m.angle - from.angle)
      const shape: Shape = {
        centre: { x: now.centre.x + q.x, y: now.centre.y + q.y },
        width: m.width * Math.hypot(wider * a, higher * b),
        height: m.height * Math.hypot(wider * b, higher * a),
        angle: m.angle + now.angle - from.angle,
      }
      return this._put(m, shape)
    })
  }

  /** The frame as it was written last, which costs no layout. */
  _now(): Shape {
    const el = this.element
    const place: Placement = { x: 0, y: 0, rest: '' }
    const { angle } = readAngle(el, place)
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
    const items = this._apply()
    this._group.onGroupMove?.(this._toEvent(e, kind, items))
  }

  _finish(e: InteractionEvent, kind: Kind): void {
    if (!this._start) return
    // The frame may glide to where a modifier or Escape sent it.
    if (kind === 'move') this._ease(this.element.style.transition)
    const items = this._apply()
    this._start = undefined
    this._group.onGroupEnd?.(this._toEvent(e, kind, items))
  }

  _ease(transition: string): void {
    if (!transition && !this._easing) return
    this._easing = !!transition
    if (this._group.render || this._group.scene) return
    for (const { item } of this._members) (item as unknown as HTMLElement).style.transition = transition
  }

  _toEvent(e: InteractionEvent, kind: Kind, items: Array<GroupItem<T>>): GroupEvent<T> {
    return { ...e, kind, items }
  }

  updateOptions(partial: Partial<GroupOptions<T>>): void {
    Object.assign(this._group, partial)
    if ('drag' in partial || 'resize' in partial || 'rotate' in partial) this._build()
    if ('items' in partial) this.refresh()
  }

  destroy(): void {
    this._ease('')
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
