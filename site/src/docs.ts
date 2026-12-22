import { copyButton } from './code'
import { mountDemos } from './demos'

mountDemos()

for (const pre of document.querySelectorAll<HTMLElement>('pre.shiki')) {
  const wrap = document.createElement('div')
  wrap.className = 'snippet'
  pre.replaceWith(wrap)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'copy'
  button.textContent = 'Copy'
  wrap.append(button, pre)
  copyButton(button, () => pre.textContent ?? '')
}

// The list of pages is open where there is room for it beside the text.
const menu = document.getElementById('menu') as HTMLDetailsElement
const wide = matchMedia('(min-width: 900px)')
const fit = () => (menu.open = wide.matches)
wide.addEventListener('change', fit)
fit()

const links = new Map(
  [...document.querySelectorAll<HTMLAnchorElement>('.toc a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a]),
)
const seen = new IntersectionObserver(
  (entries) => {
    const top = entries.find((e) => e.isIntersecting)
    if (!top) return
    for (const [id, a] of links) a.toggleAttribute('aria-current', id === top.target.id)
  },
  { rootMargin: '-80px 0px -70% 0px' },
)
for (const id of links.keys()) seen.observe(document.getElementById(id)!)

const find = document.getElementById('find')!
let open: (() => void) | undefined
const search = async () => {
  open ??= (await import('./search')).createSearch()
  open()
}
find.addEventListener('click', search)
addEventListener('keydown', (e) => {
  const typing = (e.target as Element).closest?.('input, textarea, select')
  if ((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) {
    e.preventDefault()
    void search()
  }
})
