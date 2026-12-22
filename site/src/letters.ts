import { draggable, prefersReducedMotion } from 'pointrix'

/** A word whose letters can be pulled out, and spring back. */
export function letters(word: HTMLElement): void {
  const all = [...word.textContent!].map((letter) => {
    const el = document.createElement('span')
    el.ariaHidden = 'true'
    el.textContent = letter
    return el
  })
  word.role = 'img'
  word.replaceChildren(...all)
  for (const el of all) {
    const it = draggable(el, {
      // The word is one thing to a screen reader, and this is only for fun.
      aria: false,
      touchAction: 'pan-y',
      onDragMove: ({ velocityX }) => (el.style.rotate = `${Math.max(-24, Math.min(24, velocityX / 60))}deg`),
      onDragEnd: ({ x, y }) => {
        it.setPosition(0, 0)
        el.style.rotate = ''
        if (prefersReducedMotion()) return
        // A spring, worked out once and handed to the browser.
        const path = Array.from({ length: 40 }, (_, i) => {
          const t = i / 39
          const share = i === 39 ? 0 : Math.exp(-5.5 * t) * Math.cos(t * 17)
          return { translate: `${x * share}px ${y * share}px`, rotate: `${share * 9}deg` }
        })
        el.animate(path, { duration: 950, easing: 'linear' })
      },
    })
  }
}
