import { afterEach, describe, expect, it } from 'vitest'
import './helpers'
import { Draggable } from '../drag'
import { Dropzone } from '../dropzone'
import { Gesturable } from '../gesture'
import { Sortable } from '../sortable'
import { firePointerDown, firePointerMove, firePointerUp, flushRAF } from './helpers'

afterEach(() => document.body.replaceChildren())

const add = () => document.body.appendChild(document.createElement('div'))

describe('options that change after the start', () => {
  it('minPointers goes back to two when it is removed', () => {
    const el = add()
    let starts = 0
    const g = new Gesturable(el, { minPointers: 3, onGestureStart: () => starts++ })
    g.updateOptions({ minPointers: undefined })
    firePointerDown(el, { pointerId: 1, clientX: 0, clientY: 0 })
    firePointerDown(el, { pointerId: 2, clientX: 50, clientY: 0 })
    firePointerMove(document, { pointerId: 2, clientX: 90, clientY: 0 })
    flushRAF()
    firePointerUp(document, { pointerId: 2, clientX: 90, clientY: 0 })
    firePointerUp(document, { pointerId: 1, clientX: 0, clientY: 0 })
    g.destroy()
    expect(starts).toBe(1)
  })

  it('aria can be turned off and on', () => {
    const el = add()
    const list = add()
    for (const instance of [new Draggable(el), new Sortable(list), new Dropzone(add())]) {
      const target = instance instanceof Draggable ? el : instance instanceof Sortable ? list : instance.element
      const name =
        instance instanceof Draggable
          ? 'aria-roledescription'
          : instance instanceof Sortable
            ? 'role'
            : 'aria-dropeffect'
      instance.updateOptions({ aria: false })
      expect(target.hasAttribute(name)).toBe(false)
      instance.updateOptions({ aria: true })
      expect(target.hasAttribute(name)).toBe(true)
      instance.destroy()
      expect(target.hasAttribute(name)).toBe(false)
    }
  })

  it('a hover class replaced while it is on does not stay for ever', () => {
    const el = add()
    const zone = new Dropzone(el, { activeClass: 'ready', hoverClass: 'old' })
    const dragged = add()
    zone.activate(dragged)
    zone.enter(dragged, 1)
    zone.updateOptions({ activeClass: undefined, hoverClass: 'new' })
    expect(el.className).toBe('new')
    zone.leave(dragged)
    expect(el.className).toBe('')
    zone.destroy()
  })
})
