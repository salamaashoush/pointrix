export const SHAPES = {
  circle: { path: 'M50 6a44 44 0 1 0 0 88a44 44 0 1 0 0-88z', color: 'red', name: 'Red circle' },
  square: { path: 'M18 10h64q8 0 8 8v64q0 8-8 8H18q-8 0-8-8V18q0-8 8-8z', color: 'white', name: 'White square' },
  triangle: { path: 'M43 13q7-11 14 0l37 62q6 13-8 13H14q-14 0-8-13z', color: 'pink', name: 'Pink triangle' },
  star: {
    path: 'M45 9q5-9 10 0l9 20 22 3q9 2 3 9L73 57l4 22q1 9-7 5L50 74 30 84q-8 4-7-5l4-22L11 41q-6-7 3-9l22-3z',
    color: 'ink',
    name: 'Black star',
  },
  arch: {
    path: 'M6 78V56a44 44 0 0 1 88 0v22q0 8-8 8H70q-8 0-8-8V60a12 12 0 0 0-24 0v18q0 8-8 8H14q-8 0-8-8z',
    color: 'sky',
    name: 'Blue arch',
  },
} as const
export type Shape = keyof typeof SHAPES

/** A block seen from slightly above: its side is the same outline, drawn again and again further down. */
export function block(shape: Shape, depth = 12): string {
  const { path, color } = SHAPES[shape]
  const side = Array.from(
    { length: depth },
    (_, i) => `<path d="${path}" transform="translate(0 ${depth - i})" fill="var(--${color}-side)"/>`,
  ).join('')
  return `<svg viewBox="0 0 100 ${100 + depth}" aria-hidden="true">${side}<path d="${path}" fill="var(--${color})"/></svg>`
}
