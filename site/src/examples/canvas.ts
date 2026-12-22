// A node editor drawn on a canvas. There is one element, and everything in it is only data.
import { canvasDrag, viewport } from 'pointrix'

interface Node {
  kind: 'node'
  name: string
  x: number
  y: number
  color: string
  inputs: number
  outputs: number
}
/** The loose end of a wire, while it is pulled. */
interface End {
  kind: 'end'
  from: Node
  port: number
  x: number
  y: number
}
interface Wire {
  from: Node
  port: number
  to: Node
  input: number
}

const WIDTH = 150
const ROW = 26
const HEAD = 40
const canvas = document.querySelector<HTMLCanvasElement>('canvas')!
const context = canvas.getContext('2d')!

/** A canvas knows nothing of CSS variables, so an element has to say what they come to. */
let shades: Record<'wire' | 'card' | 'link', string>
function readShades(): void {
  const read = (name: string) => {
    canvas.style.color = `var(--${name})`
    return getComputedStyle(canvas).color
  }
  shades = { wire: read('wire'), card: read('card'), link: read('link') }
}
readShades()

const node = (name: string, x: number, y: number, shade: string, inputs: number, outputs: number): Node => ({
  kind: 'node',
  name,
  x,
  y,
  color: shade,
  inputs,
  outputs,
})
const nodes = [
  node('Keyboard', 0, 60, '#ffcb1f', 0, 2),
  node('Clock', 0, 230, '#ffcb1f', 0, 1),
  node('Oscillator', 230, 0, '#7cc7ff', 1, 1),
  node('Noise', 230, 130, '#7cc7ff', 0, 1),
  node('Envelope', 230, 260, '#ffb3cf', 2, 1),
  node('Mixer', 460, 50, '#ff4b2b', 3, 1),
  node('Filter', 690, 90, '#ff4b2b', 2, 1),
  node('Echo', 690, 250, '#ffb3cf', 1, 1),
  node('Speaker', 920, 150, '#ffcb1f', 2, 0),
]
const at = (name: string) => nodes.find((n) => n.name === name)!
let wires: Wire[] = (
  [
    ['Keyboard', 0, 'Oscillator', 0],
    ['Keyboard', 1, 'Envelope', 0],
    ['Clock', 0, 'Envelope', 1],
    ['Oscillator', 0, 'Mixer', 0],
    ['Noise', 0, 'Mixer', 1],
    ['Mixer', 0, 'Filter', 0],
    ['Envelope', 0, 'Filter', 1],
    ['Filter', 0, 'Speaker', 0],
  ] as const
).map(([from, port, to, input]) => ({ from: at(from), port, to: at(to), input }))

const heightOf = (n: Node) => HEAD + Math.max(n.inputs, n.outputs) * ROW + 8
const outAt = (n: Node, i: number) => ({ x: n.x + WIDTH, y: n.y + HEAD + ROW * (i + 0.5) })
const inAt = (n: Node, i: number) => ({ x: n.x, y: n.y + HEAD + ROW * (i + 0.5) })
const near = (a: { x: number; y: number }, b: { x: number; y: number }, reach = 13) =>
  Math.hypot(a.x - b.x, a.y - b.y) < reach
const inputAt = (p: { x: number; y: number }) => {
  for (const n of nodes) for (let i = 0; i < n.inputs; i++) if (near(inAt(n, i), p, 20)) return { to: n, input: i }
  return null
}

let end: End | null = null
let focused: Node | null = null
let waiting = 0
/** Many things can change in a frame, and it is drawn once. */
const draw = () => (waiting ||= requestAnimationFrame(paint))

const view = viewport(canvas, { pan: 'drag', min: 0.3, max: 3, onChange: draw })

const drag = canvasDrag<Node | End>(canvas, {
  camera: () => view.matrix,
  momentum: true,
  pick: (p) => {
    for (const n of nodes)
      for (let i = 0; i < n.outputs; i++) if (near(outAt(n, i), p)) return { kind: 'end', from: n, port: i, ...p }
    // A wire that is in already can be pulled out again.
    const taken = inputAt(p)
    const wire =
      taken && wires.find((w) => w.to === taken.to && w.input === taken.input && near(inAt(w.to, w.input), p))
    if (wire) return { kind: 'end', from: wire.from, port: wire.port, ...p }
    return nodes.findLast((n) => p.x > n.x && p.x < n.x + WIDTH && p.y > n.y && p.y < n.y + heightOf(n))
  },
  render: ({ x, y }, object) => {
    object.x = x
    object.y = y
    draw()
  },
  onDragStart: ({ object, pointers }) => {
    if (object.kind === 'end') {
      end = object
      const { start } = pointers[0]
      const taken = inputAt(drag.toObjects(start.x, start.y))
      if (taken) wires = wires.filter((w) => w.to !== taken.to || w.input !== taken.input)
    } else {
      // On top of the others from now on.
      nodes.push(...nodes.splice(nodes.indexOf(object), 1))
      focused = null
    }
    draw()
  },
  onDragEnd: ({ object, cancelled }) => {
    if (object.kind !== 'end') return
    const found = cancelled ? null : inputAt(object)
    if (found && found.to !== object.from) {
      wires = wires.filter((w) => w.to !== found.to || w.input !== found.input)
      wires.push({ from: object.from, port: object.port, ...found })
    }
    end = null
    draw()
  },
})

function curve(a: { x: number; y: number }, b: { x: number; y: number }): void {
  const bend = Math.max(40, Math.abs(b.x - a.x) / 2)
  context.beginPath()
  context.moveTo(a.x, a.y)
  context.bezierCurveTo(a.x + bend, a.y, b.x - bend, b.y, b.x, b.y)
  context.stroke()
}
function dot(p: { x: number; y: number }, fill: string): void {
  context.beginPath()
  context.arc(p.x, p.y, 6, 0, 7)
  context.fillStyle = fill
  context.fill()
}

function paint(): void {
  waiting = 0
  const ratio = devicePixelRatio
  const { clientWidth: w, clientHeight: h } = canvas
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  const { a, d, e, f } = view.matrix
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(a * ratio, 0, 0, d * ratio, e * ratio, f * ratio)

  const line = shades.wire
  context.lineWidth = 4
  context.lineCap = 'round'
  context.strokeStyle = line
  for (const wire of wires) curve(outAt(wire.from, wire.port), inAt(wire.to, wire.input))
  if (end) curve(outAt(end.from, end.port), end)

  for (const n of nodes) {
    const height = heightOf(n)
    context.fillStyle = shades.card
    context.beginPath()
    context.roundRect(n.x, n.y, WIDTH, height, 12)
    context.fill()
    context.fillStyle = n.color
    context.beginPath()
    context.roundRect(n.x, n.y, WIDTH, HEAD - 8, [12, 12, 0, 0])
    context.fill()
    context.fillStyle = '#131316'
    context.font = "650 15px 'Archivo Variable', sans-serif"
    context.textBaseline = 'middle'
    context.fillText(n.name, n.x + 12, n.y + (HEAD - 8) / 2)
    if (n === focused) {
      context.strokeStyle = shades.link
      context.lineWidth = 3
      context.beginPath()
      context.roundRect(n.x - 4, n.y - 4, WIDTH + 8, height + 8, 15)
      context.stroke()
    }
    const open = end && end.from !== n
    for (let i = 0; i < n.inputs; i++) dot(inAt(n, i), open ? '#2340ff' : line)
    for (let i = 0; i < n.outputs; i++) dot(outAt(n, i), line)
  }
}

// A canvas has nothing to focus, so each node also has a button inside it, for keys and screen readers.
for (const n of nodes) {
  const button = document.createElement('button')
  button.textContent = n.name
  button.addEventListener('focus', () => {
    focused = n
    draw()
  })
  button.addEventListener('blur', () => {
    focused = null
    draw()
  })
  button.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!step || !drag.grab(n)) return
    e.preventDefault()
    const far = e.shiftKey ? 50 : 10
    drag.moveBy(step[0] * far, step[1] * far)
    drag.release()
    focused = n
  })
  canvas.append(button)
}

const fit = () => view.fit({ x: 0, y: 0, width: 1070, height: 360 }, innerWidth < 700 ? 16 : 60)
document.querySelector('#fit')!.addEventListener('click', fit)
new ResizeObserver(() => (fit(), paint())).observe(canvas)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  readShades()
  draw()
})
void document.fonts.ready.then(draw)
