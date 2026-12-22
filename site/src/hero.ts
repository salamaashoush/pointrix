// The objects at the top of the page. They exist only in a shader. `canvasDrag` moves them, and knows
// them as circles with a place.
import { canvasDrag, prefersReducedMotion } from 'pointrix'

interface Body {
  name: string
  kind: 0 | 1 | 2 | 3 | 4
  color: [number, number, number]
  /** Radius, as a share of the smaller side of the stage. */
  size: number
  /** Where it starts, as shares of the stage: on a wide one, and on a tall one. */
  wide: [number, number]
  tall: [number, number]
  x: number
  y: number
  /** What is drawn trails behind, and leans into its movement. */
  seen: { x: number; y: number; vx: number; vy: number; ax: number; ay: number; az: number }
}

const rgb = (hex: number): [number, number, number] =>
  // Light adds up in linear space, and colours are given in the other one.
  [hex >> 16, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as [number, number, number]

const make = (
  name: string,
  kind: Body['kind'],
  color: number,
  size: number,
  wide: Body['wide'],
  tall: Body['tall'],
  [ax, ay, az]: [number, number, number],
): Body => ({
  name,
  kind,
  color: rgb(color),
  size,
  wide,
  tall,
  x: 0,
  y: 0,
  seen: { x: 0, y: 0, vx: 0, vy: 0, ax, ay, az },
})

const N = 7
const VERTEX = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, 0, 1); }`

const FRAGMENT = `#version 300 es
precision highp float;
#define N ${N}
uniform vec2 stage; uniform float ratio; uniform vec3 paper; uniform float night;
uniform vec4 body[N]; uniform mat3 turn[N]; uniform vec3 tint[N]; uniform int kind[N];
uniform float melt;
out vec4 color;

float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float one(int i, vec3 p) {
  float s = body[i].w;
  vec3 q = turn[i] * (p - body[i].xyz);
  int k = kind[i];
  if (k == 0) return length(q) - s;
  if (k == 1) return box(q, vec3(s * .78), s * .26);
  if (k == 2) return length(vec2(length(q.xy) - s * .68, q.z)) - s * .32;
  if (k == 3) { q.y -= clamp(q.y, -s * .56, s * .56); return length(q) - s * .44; }
  // A pill that was pressed flat.
  vec2 d = vec2(length(q.xy), abs(q.z)) - vec2(s * .92, s * .3) + s * .26;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - s * .26;
}
float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k * (1. / 6.); }
float map(vec3 p) { float d = 1e5; for (int i = 0; i < N; i++) d = join(d, one(i, p), melt); return d; }

// The studio: a large soft light above, a narrow one at the left, and a bright floor.
vec3 room(vec3 d) {
  vec3 c = mix(vec3(.16, .17, .2), vec3(.62, .65, .72), smoothstep(-1., 1., d.y)) * mix(1., .32, night);
  c += vec3(1.) * 2.6 * smoothstep(.62, .78, d.y) * smoothstep(.75, .55, abs(d.x + .1));
  c += vec3(1., .97, .92) * 1.7 * smoothstep(.80, .92, -d.x + d.z * .22) * smoothstep(.62, .4, abs(d.y - .05));
  c += vec3(.55, .65, 1.) * .8 * smoothstep(.72, .98, d.x) * smoothstep(.7, .2, abs(d.y + .1));
  c += paper * .55 * smoothstep(-.25, -1., d.y);
  return c;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, stage.y * ratio - gl_FragCoord.y) / ratio;
  vec3 c = paper;
  // The wall behind: light falls off to the edges, and every object leaves a shadow.
  vec2 uv = px / stage;
  float fall = dot((uv - vec2(.66, .36)) * vec2(1.25, 1.5), (uv - vec2(.66, .36)) * vec2(1.25, 1.5));
  c = mix(c * (1.06 - .16 * fall), c * (.55 + 4.6 * exp(-fall * 3.2)), night);
  float shade = 0., near = 1e5;
  for (int i = 0; i < N; i++) {
    float s = body[i].w;
    vec2 q = px - vec2(body[i].x, -body[i].y);
    near = min(near, length(q) - s * 1.12);
    vec2 far = (q - vec2(.34, .62) * s) / (s * 1.12);
    shade += .5 * exp(-dot(far, far) * 1.25);
  }
  c *= 1. - min(shade, .8) * mix(.42, .75, night);

  if (near < melt * .6) {
    vec3 p = vec3(px.x, -px.y, 400.);
    float t = 0., d = 0.;
    bool hit = false;
    for (int i = 0; i < 56; i++) {
      d = map(p);
      if (d < .35) { hit = true; break; }
      p.z -= d;
      if (p.z < -400.) break;
    }
    if (hit || d < 1.2) {
      const vec2 e = vec2(1, -1) * .7;
      vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
      vec3 base = vec3(0); float all = 0., big = 0.;
      for (int i = 0; i < N; i++) {
        float w = exp(-max(one(i, p), 0.) / (melt * .2));
        base += tint[i] * w; all += w; big = max(big, body[i].w);
      }
      base /= all;
      vec3 light = normalize(vec3(-.45, .8, .62));
      float dark = 1., s = 7.;
      for (int i = 0; i < 9; i++) { float h = map(p + n * 2. + light * s); dark = min(dark, 5. * h / s); s += clamp(h, 7., 40.); }
      dark = smoothstep(-.1, 1., dark);
      float open = clamp(.35 + .65 * map(p + n * big * .28) / (big * .28), 0., 1.);
      float wrap = max(dot(n, light) * .62 + .38, 0.);
      // Some light goes in and comes out again elsewhere, warmer.
      vec3 deep = pow(base, vec3(1.35)) * .55;
      vec3 body_ = base * (wrap * mix(.55, 1., dark) * 1.02 + .26 * open * mix(1., .5, night)) + deep * (1. - wrap) * .5;
      vec3 r = reflect(vec3(0, 0, -1), n);
      float edge = pow(1. - max(n.z, 0.), 4.);
      vec3 shine = room(r) * mix(.05, .7, edge) * open;
      vec3 seen = body_ + shine;
      // A smooth outline, as the ray only knows hit or not.
      c = mix(c, seen, hit ? 1. : smoothstep(1.2, .35, d));
    }
  }
  c = c / (1. + c * .12) * 1.1;
  c = pow(max(c, 0.), vec3(1. / 2.2));
  // Breaks up the steps in the gradients.
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  color = vec4(c, 1);
}`

export function hero(stage: HTMLElement, canvas: HTMLCanvasElement): void {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    // Once all is still nothing is drawn any more, and the picture has to outlast a repaint of the page.
    preserveDrawingBuffer: true,
  })
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl?.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  // Without a graphics card the page itself would pay for every frame. A picture of the same takes its place.
  if (!gl || /swiftshader|llvmpipe|softpipe|software/i.test(renderer)) {
    stage.classList.add('no-webgl')
    return
  }
  const bodies = [
    make('Red ring', 2, 0xff3d14, 0.2, [0.6, 0.3], [0.72, 0.18], [0.5, -0.55, 0.2]),
    make('Blue ball', 0, 0x1f3dff, 0.145, [0.79, 0.23], [0.21, 0.17], [0, 0, 0]),
    make('Yellow cube', 1, 0xffb800, 0.155, [0.885, 0.47], [0.8, 0.36], [0.55, 0.62, 0.1]),
    make('White pill', 3, 0xdedee4, 0.17, [0.725, 0.55], [0.46, 0.29], [0.3, 0.2, 0.85]),
    make('Pink disc', 4, 0xff7fb0, 0.125, [0.4, 0.35], [0.15, 0.36], [0.75, 0.35, 0]),
    make('Black ball', 0, 0x101014, 0.082, [0.52, 0.6], [0.5, 0.405], [0, 0, 0]),
    make('Red ball', 0, 0xff3d14, 0.055, [0.49, 0.17], [0.46, 0.13], [0, 0, 0]),
  ]

  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  // One triangle that is larger than the screen.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.bindAttribLocation(program, 0, 'at')
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0)
  const at = Object.fromEntries(
    ['stage', 'ratio', 'paper', 'night', 'body', 'turn', 'tint', 'kind', 'melt'].map((n) => [
      n,
      gl.getUniformLocation(program, n),
    ]),
  )
  gl.uniform3fv(
    at.tint,
    bodies.flatMap((b) => b.color),
  )
  gl.uniform1iv(
    at.kind,
    bodies.map((b) => b.kind),
  )

  let unit = 1
  let width = 0
  let height = 0
  const radius = (b: Body) => b.size * unit

  const night = matchMedia('(prefers-color-scheme: dark)')
  const setLight = () => {
    gl.uniform1f(at.night, night.matches ? 1 : 0)
    gl.uniform3fv(at.paper, rgb(night.matches ? 0x131317 : 0xececef))
    wake()
  }

  let held: Body | null = null
  const drag = canvasDrag<Body>(canvas, {
    momentum: { friction: 0.12 },
    // A finger that finds nothing scrolls the page.
    touchAction: 'pan-y',
    pick: ({ x, y }) =>
      bodies.filter((b) => Math.hypot(b.x - x, b.y - y) < radius(b) * 1.05).sort((a, b) => a.size - b.size)[0],
    render: ({ x, y }, b) => {
      const r = radius(b) * 0.7
      b.x = Math.max(r, Math.min(width - r, x))
      b.y = Math.max(r, Math.min(height - r, y))
      wake()
    },
    onDragStart: ({ object }) => {
      held = object
      stage.classList.add('touched')
    },
    onDragEnd: () => (held = null),
  })

  // Half as fine again as a plain screen, for smooth edges, and less where that is slow. It starts coarse,
  // times one frame, and takes what fits.
  const COARSE = 0.3
  let share = COARSE
  let timed = false
  let slow = 0
  let smooth = 0
  let most = 1
  let still = prefersReducedMotion()
  let frame = 0
  let last = 0
  let visible = true
  let stopped = false

  function measure(): void {
    const first = !width
    const [w, h] = [width, height]
    width = canvas.clientWidth
    height = canvas.clientHeight
    const isWide = width > 900
    unit = Math.min(width, height * (isWide ? 0.9 : 0.55), 900)
    for (const b of bodies) {
      const [x, y] = isWide ? b.wide : b.tall
      // On another size of screen they go where they would be on it, unless someone moved them.
      b.x = first || !w ? x * width : (b.x / w) * width
      b.y = first || !h ? y * height : (b.y / h) * height
      if (first) Object.assign(b.seen, { x: b.x, y: b.y + (still ? 0 : height * 0.35) })
    }
    wake()
  }

  function wake(): void {
    // Not before it has a size, or the frame that is timed would be an empty one.
    if (visible && !stopped && width) frame ||= requestAnimationFrame(tick)
  }

  const matrix = new Float32Array(N * 9)
  const places = new Float32Array(N * 4)
  function tick(now: number): void {
    frame = 0
    const passed = last ? Math.min(now - last, 60) : 16
    if (last && passed > 26) {
      slow += Math.min(6, Math.floor((now - last) / 26))
      smooth = 0
    } else {
      if (slow) slow--
      // A graphics card that was asleep looks slow at first, so it gets sharper while it keeps up.
      if (last && ++smooth > 15 && share < most) {
        share = Math.min(most, share * 1.3)
        smooth = 0
      }
    }
    if (slow > 12) {
      // Coarser, not to be tried again, and in the end only when something is dragged.
      if (share > 0.4) most = share *= 0.75
      else still = true
      slow = 0
    }
    last = now
    const dt = passed / 1000
    let moving = !still
    bodies.forEach((b, i) => {
      const s = b.seen
      const float = still ? 0 : unit * 0.012
      const goalX = b.x + Math.sin(now / 1700 + i * 1.7) * float
      const goalY = b.y + Math.cos(now / 2100 + i * 2.3) * float * 1.6
      // A spring that is stiffer in the hand.
      const pull = b === held ? 420 : 90
      const drag_ = b === held ? 34 : 13
      const steps = Math.ceil(passed / 9)
      for (let k = 0; k < steps; k++) {
        s.vx += ((goalX - s.x) * pull - s.vx * drag_) * (dt / steps)
        s.vy += ((goalY - s.y) * pull - s.vy * drag_) * (dt / steps)
        s.x += s.vx * (dt / steps)
        s.y += s.vy * (dt / steps)
      }
      // It rolls with what it is moved by.
      s.ay += (s.vx * dt) / (radius(b) * 1.6)
      s.ax += (s.vy * dt) / (radius(b) * 1.6)
      if (!still) s.az += dt * 0.05
      if (Math.abs(s.vx) + Math.abs(s.vy) > 1) moving = true

      places.set([s.x, -s.y, 0, radius(b) * (b === held ? 1.04 : 1)], i * 4)
      const [cx, sx, cy, sy, cz, sz] = [s.ax, s.ay, s.az].flatMap((a) => [Math.cos(a), Math.sin(a)])
      matrix.set(
        [
          cy * cz,
          sx * sy * cz - cx * sz,
          cx * sy * cz + sx * sz,
          cy * sz,
          sx * sy * sz + cx * cz,
          cx * sy * sz - sx * cz,
          -sy,
          sx * cy,
          cx * cy,
        ],
        i * 9,
      )
    })

    const ratio = 1.5 * share
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)]
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl!.viewport(0, 0, w, h)
    }
    gl!.uniform2f(at.stage, width, height)
    gl!.uniform1f(at.ratio, ratio)
    gl!.uniform1f(at.melt, unit * 0.075)
    gl!.uniform4fv(at.body, places)
    gl!.uniformMatrix3fv(at.turn, false, matrix)
    gl!.drawArrays(gl!.TRIANGLES, 0, 3)
    if (!timed) {
      timed = true
      // Reading a pixel waits until all before it is drawn. The first frame also builds the shader.
      const pixel = new Uint8Array(4)
      const ball = bodies[1].seen
      const wait = () => gl!.readPixels(ball.x * ratio, h - ball.y * ratio, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, pixel)
      wait()
      const from = performance.now()
      gl!.drawArrays(gl!.TRIANGLES, 0, 3)
      wait()
      const took = performance.now() - from
      // Not every browser says that it has no graphics card, and some draw nothing without one.
      const isThere = pixel[2] > pixel[0] + 40
      if (took > 40 || !isThere) {
        stage.classList.add('no-webgl')
        drag.destroy()
        canvas.remove()
        stopped = true
        return
      }
      stage.classList.add('drawn')
      const fits = COARSE * Math.sqrt(8 / Math.max(took, 0.1))
      if (fits < COARSE) still = true
      share = Math.max(0.15, Math.min(1, fits))
      last = 0
      wake()
      return
    }
    if (moving) wake()
    else last = 0
  }

  // For keys and screen readers, as a canvas has nothing to focus.
  for (const b of bodies) {
    const button = document.createElement('button')
    button.textContent = b.name
    button.addEventListener('focus', () => ((held = b), wake()))
    button.addEventListener('blur', () => ((held = null), wake()))
    button.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!step || !drag.grab(b)) return
      e.preventDefault()
      drag.moveBy(step[0] * 40, step[1] * 40)
      drag.release()
      held = b
    })
    canvas.append(button)
  }

  new ResizeObserver(measure).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    last = 0
    wake()
  }).observe(canvas)
  document.addEventListener('visibilitychange', () => (last = 0))
  night.addEventListener('change', setLight)
  setLight()
}
