import entries from 'virtual:search'

const base = `${import.meta.env.BASE_URL}docs/`

function rank(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return entries
    .map((entry) => {
      const heading = entry.heading.toLowerCase()
      const text = `${entry.page} ${entry.text}`.toLowerCase()
      let score = 0
      for (const w of words) {
        if (heading.startsWith(w)) score += 12
        else if (heading.includes(w)) score += 8
        else if (text.includes(w)) score += 1
        else return { entry, score: 0 }
      }
      return { entry, score: score + (entry.heading === entry.page ? 2 : 0) }
    })
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
}

/** Builds the dialog, and returns what opens it. */
export function createSearch(): () => void {
  const dialog = document.createElement('dialog')
  dialog.className = 'search'
  dialog.innerHTML =
    '<form method="dialog"><input type="search" aria-label="Search the docs" placeholder="Search the docs" autocomplete="off"></form><ul></ul><p role="status"></p>'
  document.body.append(dialog)
  const input = dialog.querySelector('input')!
  const list = dialog.querySelector('ul')!
  const status = dialog.querySelector('p')!

  input.addEventListener('input', () => {
    const found = rank(input.value)
    list.replaceChildren(
      ...found.map(({ entry }) => {
        const li = document.createElement('li')
        const a = document.createElement('a')
        a.href = base + entry.url
        const page = document.createElement('small')
        page.textContent = entry.page
        a.append(entry.heading, page)
        li.append(a)
        return li
      }),
    )
    status.textContent = input.value.trim() && !found.length ? 'Nothing found.' : ''
  })
  dialog.addEventListener('keydown', (e) => {
    const links = [...list.querySelectorAll('a')]
    const at = links.indexOf(document.activeElement as HTMLAnchorElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = at + (e.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) input.focus()
      else links[Math.min(next, links.length - 1)]?.focus()
    } else if (e.key === 'Enter' && at < 0) {
      e.preventDefault()
      links[0]?.click()
    }
  })
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || (e.target as Element).closest('a')) dialog.close()
  })
  return () => {
    dialog.showModal()
    input.select()
  }
}
