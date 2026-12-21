import { afterEach, describe, expect, it, vi } from 'vitest'
import * as barqCore from '@barqjs/core'
import * as solidCore from 'solid-js'
import * as barq from '../barq'
import * as solid from '../solid'
import { bind } from '../binding'
import { interactable } from '../index'

interface Core {
  createRoot<T>(fn: (dispose: () => void) => T): T
  createSignal<T>(value: T): [() => T, (value: T) => void]
  flush(): void
}

const cases: Array<[string, Core, typeof barq]> = [
  ['barq', barqCore as unknown as Core, barq],
  ['solid 2', solidCore as unknown as Core, solid as unknown as typeof barq],
]

afterEach(() => document.body.replaceChildren())

for (const [name, core, adapter] of cases) {
  describe(name, () => {
    it('creates once, follows signals, and cleans up with its owner', () => {
      const el = document.createElement('div')
      document.body.append(el)
      const { box, setCursor, dispose } = core.createRoot((end) => {
        const [cursor, set] = core.createSignal(true)
        const handle = adapter.createDraggable(() => ({ styleCursor: cursor() }))
        handle(el)
        return { box: handle, setCursor: set, dispose: end }
      })
      core.flush()
      const instance = box.instance
      expect(instance).not.toBeNull()
      expect(el.style.cursor).toBe('grab')

      setCursor(false)
      core.flush()
      expect(el.style.cursor).toBe('')
      expect(box.instance).toBe(instance)

      dispose()
      expect(box.instance).toBeNull()
      expect(el.style.touchAction).toBe('')
    })
  })
}

describe('bind', () => {
  const setup = (options: Record<string, unknown>) => {
    const updateOptions = vi.fn()
    let given: Record<string, unknown> = {}
    const b = bind(
      (_el, o: Record<string, unknown>) => {
        given = o
        return { updateOptions, destroy: vi.fn() }
      },
      document.createElement('div'),
      options,
    )
    return { b, updateOptions, given: () => given }
  }

  it('does no work for new closures and equal literals', () => {
    const { b, updateOptions } = setup({ grid: { x: 1, y: 1 }, onMove: () => 1 })
    b.update({ grid: { x: 1, y: 1 }, onMove: () => 2 })
    expect(updateOptions).not.toHaveBeenCalled()
  })

  it('calls the newest callback', () => {
    const { b, given } = setup({ onMove: () => 1 })
    b.update({ onMove: () => 2 })
    expect((given().onMove as () => number)()).toBe(2)
  })

  it('adds callbacks that appear later and clears options that go away', () => {
    const { b, updateOptions } = setup({ axis: 'x' })
    b.update({ onMove: () => 3 })
    const [changed] = updateOptions.mock.calls[0]
    expect(changed).toHaveProperty('axis', undefined)
    expect(changed.onMove()).toBe(3)
  })
})

describe('interactable', () => {
  it('adds and removes parts on update', () => {
    const el = document.createElement('div')
    const both = interactable(el, { drag: true })
    const { drag } = both
    both.update({ drag: { axis: 'x' }, resize: true })
    expect(both.drag).toBe(drag)
    expect(both.resize).not.toBeNull()
    both.update({ resize: true })
    expect(both.drag).toBeNull()
    both.destroy()
    expect(both.resize).toBeNull()
  })
})

describe('lifecycle', () => {
  it('an AbortSignal destroys an instance', () => {
    const el = document.createElement('div')
    const controller = new AbortController()
    interactable(el, { drag: { signal: controller.signal } })
    expect(el.style.touchAction).toBe('none')
    controller.abort()
    expect(el.style.touchAction).toBe('')
  })
})
