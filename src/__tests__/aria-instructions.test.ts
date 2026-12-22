import { afterEach, expect, it } from 'vitest'
import './helpers'
import { Draggable } from '../drag'
import { Sortable } from '../sortable'

afterEach(() => document.body.replaceChildren())

const add = (html: string) => {
  document.body.insertAdjacentHTML('beforeend', html)
  return document.body.lastElementChild as HTMLElement
}
const instructed = (el: Element) => el.hasAttribute('aria-describedby')
const picksUp = (el: HTMLElement, moving: { interacting: boolean }) => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
  return moving.interacting
}

for (const [name, html, options] of [
  ['a plain element', '<div></div>', {}],
  ['a button, which keeps its own keys', '<button></button>', {}],
  ['a link, which keeps its own keys', '<a href="#x"></a>', {}],
  ['an element with keyboard: false', '<div></div>', { keyboard: false }],
] as const) {
  it(`tells how to use the keys only where they work: ${name}`, () => {
    const el = add(html)
    const d = new Draggable(el, options)
    expect(instructed(el)).toBe(picksUp(el, d))
    d.destroy()

    const nav = add('<nav></nav>')
    nav.append(el)
    const s = new Sortable(nav, options)
    expect(instructed(el)).toBe(picksUp(el, s))
    s.destroy()
  })
}
