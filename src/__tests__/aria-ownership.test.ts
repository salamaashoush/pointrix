import { afterEach, describe, expect, it } from 'vitest'
import './helpers'
import { Draggable } from '../drag'
import { Sortable } from '../sortable'

afterEach(() => document.body.replaceChildren())

const add = (html: string) => {
  document.body.insertAdjacentHTML('beforeend', html)
  return document.body.lastElementChild as HTMLElement
}

describe('attributes the page already has', () => {
  it('are kept, next to ours', () => {
    const el = add('<div aria-describedby="price" aria-roledescription="Karte"></div>')
    const d = new Draggable(el)
    expect(el.getAttribute('aria-describedby')).toBe('price pointrix-instructions')
    expect(el.getAttribute('aria-roledescription')).toBe('Karte')
    d.destroy()
    expect(el.getAttribute('aria-describedby')).toBe('price')
    expect(el.getAttribute('aria-roledescription')).toBe('Karte')
  })

  it('stay when the item is destroyed', () => {
    const el = add('<div role="group" tabindex="-1"></div>')
    new Draggable(el).destroy()
    expect(el.getAttribute('role')).toBe('group')
    expect(el.getAttribute('tabindex')).toBe('-1')
  })
})

describe('attributes we added', () => {
  it('leave no button behind that does nothing', () => {
    const el = add('<div></div>')
    new Draggable(el).destroy()
    expect(el.hasAttribute('role')).toBe(false)
    expect(el.hasAttribute('tabindex')).toBe(false)
  })

  it('leave no options behind without a listbox', () => {
    const ul = add('<ul><li>a</li></ul>')
    new Sortable(ul).destroy()
    expect(ul.children[0].hasAttribute('role')).toBe(false)
    expect(ul.children[0].hasAttribute('tabindex')).toBe(false)
  })
})
