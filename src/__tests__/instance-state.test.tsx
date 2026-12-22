import { flushRAF } from './helpers'
import { afterEach, describe, expect, it } from 'vitest'
import React, { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { effectScope, nextTick } from 'vue'
import * as barqCore from '@barqjs/core'
import * as solidCore from 'solid-js'
import * as barq from '../barq'
import * as solid from '../solid'
import * as vue from '../vue'
import { useDraggable, useInstanceState } from '../react'
import type { Draggable } from '../drag'

const send = (el: EventTarget, type: string, clientX: number) =>
  el.dispatchEvent(
    new PointerEvent(type, { clientX, clientY: 5, pointerId: 1, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }),
  )
const pull = (el: HTMLElement) => {
  send(el, 'pointerdown', 5)
  send(document, 'pointermove', 40)
  flushRAF()
}
const element = () => document.body.appendChild(document.createElement('div'))

afterEach(() => document.body.replaceChildren())

describe('editor tools', () => {
  it('are in every binding', async () => {
    const svelte = await import('../svelte')
    const react = await import('../react')
    for (const name of [
      'Rotatable',
      'Selectable',
      'Viewport',
      'CanvasDrag',
      'Group',
      'VirtualSortable',
      'NativeDrop',
    ]) {
      expect(react).toHaveProperty(`use${name}`)
      expect(vue).toHaveProperty(`use${name}`)
      expect(solid).toHaveProperty(`create${name}`)
      expect(barq).toHaveProperty(`create${name}`)
      expect(svelte).toHaveProperty(name[0].toLowerCase() + name.slice(1))
    }
  })

  it('reach the newest callback without a new instance', async () => {
    const { selectable } = await import('../svelte')
    const stage = element()
    const item = stage.appendChild(document.createElement('b'))
    const seen: string[] = []
    const action = selectable(stage, { items: 'b', onSelect: () => seen.push('old') })
    action.update({ items: 'b', onSelect: (all) => seen.push(`new ${all.length}`) })
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, buttons: 1 }))
    expect(seen).toEqual(['new 1'])
    action.destroy()
    expect(item.className).toBe('')
  })
})

describe('the state of an instance', () => {
  it('renders React again', () => {
    function Box() {
      const drag = useRef<Draggable>(null)
      const ref = useDraggable({}, drag)
      return <div ref={ref}>{String(useInstanceState(drag, (d) => d.interacting))}</div>
    }
    const root = createRoot(element())
    act(() => root.render(<Box />))
    const box = document.querySelector<HTMLElement>('body > div > div')!
    expect(box.textContent).toBe('false')
    act(() => pull(box))
    expect(box.textContent).toBe('true')
    act(() => void send(document, 'pointerup', 40))
    expect(box.textContent).toBe('false')
    act(() => root.unmount())
  })

  it('is a ref in Vue', async () => {
    const scope = effectScope()
    const [drag, dragging] = scope.run(() => {
      const made = vue.useDraggable({})
      return [made, vue.useInstanceState(made.instance, (d) => d.interacting)] as const
    })!
    expect(dragging.value).toBeUndefined()
    const el = element()
    drag.elRef.value = el
    await nextTick()
    expect(dragging.value).toBe(false)
    pull(el)
    expect(dragging.value).toBe(true)
    send(document, 'pointerup', 40)
    expect(dragging.value).toBe(false)
    scope.stop()
  })

  for (const [name, core, adapter] of [
    ['barq', barqCore, barq],
    ['Solid', solidCore, solid as unknown as typeof barq],
  ] as const)
    it(`is a signal in ${name}`, () => {
      const { flush, createRoot: root } = core as unknown as {
        flush(): void
        createRoot<T>(fn: (dispose: () => void) => T): T
      }
      const el = element()
      const { dragging, dispose } = root((end) => {
        const drag = adapter.createDraggable({})
        const state = adapter.createInstanceState(drag, (d) => d.interacting)
        drag(el)
        return { dragging: state, dispose: end }
      })
      pull(el)
      flush()
      expect(dragging()).toBe(true)
      send(document, 'pointerup', 40)
      flush()
      expect(dragging()).toBe(false)
      dispose()
    })
})
