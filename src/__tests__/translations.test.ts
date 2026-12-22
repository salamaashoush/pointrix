import { afterEach, expect, it } from 'vitest'
import './helpers'
import { getMessages, setMessages } from '../aria'
import { Draggable } from '../drag'
import { Sortable } from '../sortable'

const english = { ...getMessages() }
afterEach(() => {
  setMessages(english)
  document.body.replaceChildren()
})

const add = (tag: string) => document.body.appendChild(document.createElement(tag))

it('a translation that loads late reaches elements that exist', () => {
  const el = add('div')
  const { enabled } = new Draggable(el)
  expect(enabled).toBe(true)
  setMessages({ instructions: 'Leertaste zum Aufnehmen' })
  expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toBe('Leertaste zum Aufnehmen')
})

it('leaves no English behind', () => {
  setMessages({
    draggable: 'verschiebbar',
    sortable: 'sortierbar',
    item: (pos) => `Element ${pos}`,
    pickedUp: (label) => `${label} aufgenommen`,
  })
  const el = add('div')
  const { enabled } = new Draggable(el)
  expect(enabled).toBe(true)
  expect(el.getAttribute('aria-roledescription')).toBe('verschiebbar')

  const list = add('ul')
  const item = list.appendChild(document.createElement('li'))
  const { container } = new Sortable(list)
  expect(container).toBe(list)
  expect(item.getAttribute('aria-roledescription')).toBe('sortierbar')
  item.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
  expect(document.querySelector('[aria-live]')!.textContent).toBe('Element 1 aufgenommen')
})
