/** Colours for code that changes while the page runs. Everything else is highlighted when the site is built. */
export function paint(pre: HTMLElement, code: string): void {
  const token = /(\/\/.*)|('[^']*')|\b(import|from|const|true|false)\b|\b(\d+)\b|(\w+)(?=\()/g
  const kinds = ['comment', 'string', 'keyword', 'constant', 'function']
  pre.replaceChildren()
  let last = 0
  for (const m of code.matchAll(token)) {
    pre.append(code.slice(last, m.index))
    const span = document.createElement('span')
    span.className = `t-${kinds[m.slice(1).findIndex(Boolean)]}`
    span.textContent = m[0]
    pre.append(span)
    last = m.index + m[0].length
  }
  pre.append(code.slice(last))
}

export function copyButton(button: HTMLElement, text: () => string): void {
  const label = button.querySelector('span') ?? button
  const was = label.textContent
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text())
      label.textContent = 'Copied'
    } catch {
      label.textContent = 'Press Ctrl+C'
    }
    setTimeout(() => (label.textContent = was), 1600)
  })
}
