import { Draggable, monitor } from 'pointrix'
import { copyButton } from './code'
import { mountDemos } from './demos'
import { hero } from './hero'
import { letters } from './letters'

letters(document.getElementById('letters')!)
mountDemos()
copyButton(document.getElementById('copy')!, () => 'npm install pointrix')
const stage = document.getElementById('hero')!
hero(stage, stage.querySelector('canvas')!)

// What the hand is doing, from the library's own page-wide events.
const readout = document.getElementById('readout')!
monitor({
  onMove: (event, instance) => {
    if (!(instance instanceof Draggable)) return
    const { x, y } = instance.getPosition()
    const { velocity } = event.pointers[0]
    const how = event.input === 'keyboard' ? 'keyboard' : event.originalEvent.pointerType
    readout.textContent = `x ${Math.round(x)}  y ${Math.round(y)}  ${Math.round(Math.hypot(velocity.x, velocity.y))} px/s  ${how}`
  },
})

const tabs = [...document.querySelectorAll<HTMLElement>('[role=tab]')]
const choose = (tab: HTMLElement) => {
  for (const t of tabs) {
    const on = t === tab
    t.ariaSelected = String(on)
    t.tabIndex = on ? 0 : -1
    document.getElementById(t.getAttribute('aria-controls')!)!.hidden = !on
  }
}
tabs.forEach((tab, i) => {
  tab.tabIndex = i ? -1 : 0
  tab.addEventListener('click', () => choose(tab))
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = tabs[(i + step + tabs.length) % tabs.length]
    choose(next)
    next.focus()
  })
})
