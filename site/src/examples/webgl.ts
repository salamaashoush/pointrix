// Blocks on a board in WebGL. pointrix only knows points on the board, and this draws them.
//
// Seen like this, from above at an angle and without perspective, the board goes to the screen
// with a plain matrix. So the camera of `canvasDrag` is all it takes to drag along the floor.
import { canvasDrag, nextPaint, prefersReducedMotion, viewport } from 'pointrix'

interface Block {
  x: number
  y: number
  width: number
  depth: number
  height: number
  color: [number, number, number]
  /** Where it is drawn. It follows `x` and `y`, and rises while it is held. */
  seen: { x: number; y: number; lift: number }
}

const SIZE = 10
const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
const block = (x: number, y: number, width: number, depth: number, height: number, hex: string): Block => ({
  x,
  y,
  width,
  depth,
  height,
  color: rgb(hex),
  seen: { x, y, lift: 0 },
})
const blocks = [
  block(1, 1, 2, 2, 3, '#ff4b2b'),
  block(4, 1, 1, 1, 5, '#ffcb1f'),
  block(6, 2, 3, 1, 1, '#7cc7ff'),
  block(1, 5, 1, 3, 2, '#ffb3cf'),
  block(4, 4, 2, 2, 2, '#ffffff'),
  block(7, 5, 1, 1, 4, '#ff4b2b'),
  block(3, 8, 3, 1, 1, '#ffcb1f'),
  block(7, 7, 2, 2, 1, '#7cc7ff'),
]

const canvas = document.querySelector('canvas')!
const gl = canvas.getContext('webgl2', { antialias: true })
if (!gl) document.body.classList.add('no-webgl')

const TILE = 44
const view = viewport(canvas, { pan: 'drag', min: 0.4, max: 3, onChange: () => wake() })
/** From the board to pixels of the canvas: its x runs right and down, its y left and down. */
const camera = () => {
  const { scale, x, y } = view.view
  const [a, b] = [0.866 * TILE * scale, 0.5 * TILE * scale]
  return { a, b, c: -a, d: b, e: x, f: y }
}
/** One unit of height is one tile up on the screen, which looks like this much further back on the board. */
const RISE = 1

let held: Block | null = null
const drag = canvasDrag<Block>(canvas, {
  camera,
  momentum: true,
  grid: undefined,
  // Along the line of sight, from the front: which block does it meet first?
  pick: ({ x, y }) => {
    let best: Block | null = null
    for (const b of blocks)
      for (let z = b.height; z >= 0; z -= 0.1) {
        const [px, py] = [x + z * RISE, y + z * RISE]
        if (px < b.x || px > b.x + b.width || py < b.y || py > b.y + b.depth) continue
        if (!best || b.x + b.y + b.width / 2 + b.depth / 2 > best.x + best.y + best.width / 2 + best.depth / 2) best = b
        break
      }
    return best
  },
  place: ({ x, y }, b) => {
    // Each block has its own room to move in.
    b.x = Math.max(0, Math.min(SIZE - b.width, x))
    b.y = Math.max(0, Math.min(SIZE - b.depth, y))
    wake()
  },
  onDragStart: ({ object }) => {
    held = object
    wake()
  },
  onDragEnd: () => (held = null),
  // It slides, and then falls into the nearest square.
  onDragSettle: (_, b) => {
    b.x = Math.round(b.x)
    b.y = Math.round(b.y)
    wake()
  },
})

// Drawing: one cube, drawn once for each block and once for the board.
const VERTEX = `#version 300 es
in vec3 corner; in vec3 normal;
uniform vec3 at, size; uniform vec4 plane; uniform vec2 shift, screen; uniform float up;
out vec3 n; out vec3 p;
void main() {
  p = at + corner * size;
  n = normal;
  vec2 px = vec2(plane.x * p.x + plane.z * p.y, plane.y * p.x + plane.w * p.y - up * p.z) + shift;
  float near = (p.x + p.y + p.z) / 60.0;
  gl_Position = vec4(px / screen * 2.0 - 1.0, -near, 1);
  gl_Position.y *= -1.0;
}`
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 n; in vec3 p; uniform vec3 color; uniform float board; uniform vec4 shadows[8];
out vec4 o;
void main() {
  float light = n.z > .5 ? 1.0 : n.x > .5 ? .78 : .6;
  vec3 c = color * light;
  if (board > .5 && n.z > .5) {
    vec2 g = abs(fract(p.xy - .5) - .5) / fwidth(p.xy);
    c *= mix(.86, 1.0, min(min(g.x, g.y), 1.0));
    float dark = 0.0;
    for (int i = 0; i < 8; i++) {
      vec2 d = max(shadows[i].xy - p.xy, p.xy - shadows[i].zw);
      dark = max(dark, 1.0 - smoothstep(0.0, .35, max(d.x, d.y)));
    }
    c *= 1.0 - .38 * dark;
  }
  o = vec4(c, 1);
}`

let program: WebGLProgram
const places = new Map<string, WebGLUniformLocation | null>()
const place = (name: string) => {
  if (!places.has(name)) places.set(name, gl!.getUniformLocation(program, name))
  return places.get(name)!
}
function setUp(g: WebGL2RenderingContext): void {
  program = g.createProgram()
  for (const [type, source] of [
    [g.VERTEX_SHADER, VERTEX],
    [g.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = g.createShader(type)!
    g.shaderSource(shader, source)
    g.compileShader(shader)
    g.attachShader(program, shader)
  }
  g.linkProgram(program)
  if (!g.getProgramParameter(program, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(program) ?? 'WebGL')
  g.useProgram(program)
  // The three sides that can be seen: top, and the two in front.
  const quad = (o: number[], u: number[], v: number[], n: number[]) =>
    [0, 1, 2, 2, 1, 3].flatMap((i) => [0, 1, 2].map((k) => o[k] + (i & 1 ? u[k] : 0) + (i & 2 ? v[k] : 0)).concat(n))
  const data = new Float32Array([
    ...quad([0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1]),
    ...quad([1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0]),
    ...quad([0, 1, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]),
  ])
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer())
  g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW)
  for (const [i, name] of ['corner', 'normal'].entries()) {
    const spot = g.getAttribLocation(program, name)
    g.enableVertexAttribArray(spot)
    g.vertexAttribPointer(spot, 3, g.FLOAT, false, 24, i * 12)
  }
  g.enable(g.DEPTH_TEST)
}

function paint(g: WebGL2RenderingContext): void {
  const ratio = devicePixelRatio
  const { clientWidth: w, clientHeight: h } = canvas
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  g.viewport(0, 0, canvas.width, canvas.height)
  g.clearColor(0, 0, 0, 0)
  g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
  const m = camera()
  g.uniform4f(place('plane'), m.a, m.b, m.c, m.d)
  g.uniform2f(place('shift'), m.e, m.f)
  g.uniform2f(place('screen'), w, h)
  g.uniform1f(place('up'), TILE * view.view.scale)
  g.uniform4fv(
    place('shadows'),
    blocks.flatMap(({ seen: s, width, depth }) => [s.x, s.y, s.x + width, s.y + depth]),
  )
  const cube = (at: number[], size: number[], tint: number[], board = 0) => {
    g.uniform3fv(place('at'), at)
    g.uniform3fv(place('size'), size)
    g.uniform3fv(place('color'), tint)
    g.uniform1f(place('board'), board)
    g.drawArrays(g.TRIANGLES, 0, 18)
  }
  cube([0, 0, -0.5], [SIZE, SIZE, 0.5], rgb('#5b72ff'), 1)
  for (const b of blocks) cube([b.seen.x, b.seen.y, b.seen.lift], [b.width, b.depth, b.height], b.color)
}

let last = 0
/** Draws at the end of the frame that something moved in, and goes on until nothing does. */
function wake(): void {
  if (gl) nextPaint(tick)
}
function tick(): void {
  const now = performance.now()
  let moving = false
  // By the time that passed, so it looks the same at any frame rate. After a rest it starts with one frame.
  const passed = last ? Math.min(now - last, 100) : 16
  const ease = prefersReducedMotion() ? 1 : 1 - Math.exp(-passed / 50)
  for (const b of blocks) {
    const goal = { x: b.x, y: b.y, lift: b === held ? 0.45 : 0 }
    for (const k of ['x', 'y', 'lift'] as const) {
      const gap = goal[k] - b.seen[k]
      // In the hand it is right under the pointer. Only rising, and falling into a square, take their time.
      const share = b === held && k !== 'lift' ? 1 : ease
      b.seen[k] = Math.abs(gap) < 0.002 ? goal[k] : b.seen[k] + gap * share
      moving ||= b.seen[k] !== goal[k]
    }
  }
  paint(gl!)
  last = moving ? now : 0
  if (moving) wake()
}

const NAMES = ['Red', 'Yellow tower', 'Blue bar', 'Pink wall', 'White', 'Red tower', 'Yellow bar', 'Blue slab']
blocks.forEach((b, i) => {
  const button = document.createElement('button')
  button.textContent = `${NAMES[i]} block`
  button.addEventListener('focus', () => {
    held = b
    wake()
  })
  button.addEventListener('blur', () => {
    held = null
    wake()
  })
  button.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!step || !drag.grab(b)) return
    e.preventDefault()
    // One square along the board, as it is on screen.
    const m = camera()
    drag.moveBy(m.a * step[0] + m.c * step[1], m.b * step[0] + m.d * step[1])
    drag.release()
    held = b
  })
  canvas.append(button)
})

function centre(): void {
  const { clientWidth: w, clientHeight: h } = canvas
  const scale = Math.min(w / (SIZE * TILE * 1.9), h / (SIZE * TILE * 1.6), 1.5)
  view.set({ x: w / 2, y: (h - SIZE * TILE * scale) / 2 + (innerWidth > 760 ? 10 : 30) * scale, scale })
}
document.querySelector('#fit')!.addEventListener('click', centre)
if (gl) {
  setUp(gl)
  new ResizeObserver(() => {
    centre()
    paint(gl)
  }).observe(canvas)
}
