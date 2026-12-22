import type { Guide } from 'pointrix'

/** Draws what the `guides` modifier reports: lines across, and bars that measure equal gaps. */
export const drawGuides =
  (root: HTMLElement) =>
  (guides: Guide[]): void =>
    root.replaceChildren(
      ...guides.map(({ axis, kind, at, from, to }) => {
        const mark = document.createElement('i')
        mark.className = kind
        // A line stands across its axis, and a gap lies along it.
        const upright = (axis === 'x') === (kind === 'line')
        mark.classList.toggle('upright', upright)
        Object.assign(
          mark.style,
          upright
            ? { left: `${at}px`, top: `${from}px`, height: `${to - from}px` }
            : { top: `${at}px`, left: `${from}px`, width: `${to - from}px` },
        )
        if (kind === 'gap') mark.dataset.size = String(Math.round(to - from))
        return mark
      }),
    )
