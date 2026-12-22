import { copyButton } from './code'
import { mountDemos } from './demos'
import { hero } from './hero'
import { letters } from './letters'

letters(document.getElementById('letters')!)
mountDemos()
copyButton(document.getElementById('copy')!, () => 'npm install pointrix')
hero(document.getElementById('workspace')!)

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
