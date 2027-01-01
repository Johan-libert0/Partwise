// The light that runs along a button's edge and follows the cursor.
// From React Bits "SpecularButton", https://reactbits.dev/components/specular-button. Licence: REACT_BITS_LICENSE.md.
// The drawing code, movement and settings are the original ones. Changed here: all buttons share one WebGL renderer,
// because browsers allow only about 16 at once, and it can be placed inside links as well as buttons.
import { useEffect, useRef } from 'react'

const PAD = 16
const LINE: [number, number, number] = [1, 1, 1] // #ffffff
const BASE: [number, number, number] = [0x52 / 255, 0x52 / 255, 0x52 / 255] // #525252
const [IDLE, SHINE_SIZE, SHINE_FADE, THICKNESS, GLOW, PROXIMITY] = [0.35, 10, 34, 1.2, 1, 250]

const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform float uRadius;
uniform float uPx;
uniform float uSpot;
uniform vec2 uEntry;
uniform vec3 uLineColor;
uniform vec3 uBaseColor;
uniform float uIntensity;
uniform vec2 uWindow;
uniform float uThickness;
uniform float uGlow;
out vec4 outColor;

float roundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float loopPosition(vec2 p, vec2 b, float r) {
  vec2 inner = b - r;
  float arc = 1.5707963 * r;
  float quarter = inner.x + inner.y + arc;
  vec2 a = abs(p);
  vec2 q = a - inner;
  float s = q.x > 0.0 && q.y > 0.0
    ? inner.y + atan(q.y, q.x) * r
    : (q.x > q.y ? min(a.y, inner.y) : inner.y + arc + inner.x - min(a.x, inner.x));
  if (p.x < 0.0) s = p.y >= 0.0 ? 2.0 * quarter - s : 2.0 * quarter + s;
  else if (p.y < 0.0) s = 4.0 * quarter - s;
  return s / max(4.0 * quarter, 0.0001);
}

float lobe(float position, float center) {
  float gap = abs(fract(position - center + 0.5) - 0.5);
  return 1.0 - smoothstep(uWindow.x, uWindow.x + uWindow.y, gap);
}

void main() {
  vec2 p = gl_FragCoord.xy - uCenter;
  float d = roundedBox(p, uHalf, uRadius);
  float position = loopPosition(p, uHalf, uRadius);
  float key = lobe(position, uSpot);
  float back = lobe(position, uSpot + 0.5);
  float streak = key + back * 0.45;
  float width = max(uThickness * uPx * mix(1.0, max(key, back), 0.6), 0.35);
  float band = smoothstep(-width - 0.6, -width + 0.6, d) * (1.0 - smoothstep(-0.6, 0.6, d));
  float hair = smoothstep(-uPx - 0.6, -uPx + 0.6, d) * (1.0 - smoothstep(-0.6, 0.6, d));
  float inside = 1.0 - smoothstep(-0.6, 0.6, d);
  vec2 pool = (p - uEntry) / (uHalf.y * vec2(1.6, 1.1));
  float glow = streak * 0.2 * exp(-abs(d + width * 0.5) / (5.0 * uPx)) + inside * 0.08 * exp(-dot(pool, pool));
  float light = clamp((band * streak + glow * uGlow) * uIntensity, 0.0, 1.0);
  vec4 base = vec4(uBaseColor, 1.0) * hair * 0.6;
  outColor = vec4(uLineColor, 1.0) * light + base * (1.0 - light);
}`;

const UNIFORMS = [
  'uCenter',
  'uHalf',
  'uRadius',
  'uPx',
  'uSpot',
  'uEntry',
  'uLineColor',
  'uBaseColor',
  'uIntensity',
  'uWindow',
  'uThickness',
  'uGlow'
] as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const wrap = (value: number) => value - Math.floor(value);

const loopPosition = (x: number, y: number, halfX: number, halfY: number, r: number) => {
  const innerX = halfX - r;
  const innerY = halfY - r;
  const arc = (Math.PI / 2) * r;
  const quarter = innerX + innerY + arc;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const qx = ax - innerX;
  const qy = ay - innerY;
  let s: number;
  if (qx > 0 && qy > 0) s = innerY + Math.atan2(qy, qx) * r;
  else if (qx > qy) s = Math.min(ay, innerY);
  else s = innerY + arc + innerX - Math.min(ax, innerX);
  if (x < 0) s = y >= 0 ? 2 * quarter - s : 2 * quarter + s;
  else if (y < 0) s = 4 * quarter - s;
  return wrap(s / Math.max(4 * quarter, 0.0001));
};

const rimPoint = (position: number, halfX: number, halfY: number, r: number): [number, number] => {
  const innerX = halfX - r;
  const innerY = halfY - r;
  const arc = (Math.PI / 2) * r;
  const quarter = innerX + innerY + arc;
  let s = wrap(position) * 4 * quarter;
  let signX = 1;
  let signY = 1;
  if (s > 3 * quarter) {
    s = 4 * quarter - s;
    signY = -1;
  } else if (s > 2 * quarter) {
    s -= 2 * quarter;
    signX = -1;
    signY = -1;
  } else if (s > quarter) {
    s = 2 * quarter - s;
    signX = -1;
  }
  let x = innerX - (s - innerY - arc);
  let y = halfY;
  if (s <= innerY) {
    x = halfX;
    y = s;
  } else if (s <= innerY + arc) {
    const angle = (s - innerY) / Math.max(r, 0.0001);
    x = innerX + Math.cos(angle) * r;
    y = innerY + Math.sin(angle) * r;
  }
  return [x * signX, y * signY];
};


type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>
type Light = {
  host: HTMLElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D
  width: number; height: number; ratio: number; r: number
  spot: number; level: number; press: number; ready: boolean; dirty: boolean; moving: boolean; visible: boolean
}
const lights = new Map<Element, Light>()
const pointer = { x: 0, y: 0, known: false }
let renderer: { gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; u: Uniforms } | null | undefined
let raf = 0
let last = 0

function start() {
  if (renderer !== undefined) return
  renderer = null
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
  const program = gl?.createProgram()
  if (!gl || !program) return // the plain CSS edge stays
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'aPosition')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.useProgram(program)
  gl.clearColor(0, 0, 0, 0)
  canvas.addEventListener('webglcontextlost', () => {
    renderer = undefined
    for (const l of lights.values()) l.host.removeAttribute('data-lit')
    setTimeout(() => { if (lights.size) { start(); refresh() } }, 1000)
  })
  renderer = { gl, canvas, u: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Uniforms }
}
const refresh = () => { for (const l of lights.values()) l.dirty = true; wake() }
const wake = () => { if (!raf && renderer) raf = requestAnimationFrame(frame) }

const restSpot = (l: Light) => {
  const inset = l.r * (1 - Math.SQRT1_2)
  return loopPosition(inset - l.width / 2, l.height / 2 - inset, l.width / 2, l.height / 2, l.r)
}
/** Where the light should go, and how close the cursor is (0 to 1). */
function aim(l: Light) {
  if (!pointer.known || (l.host as HTMLButtonElement).disabled) return null
  const rect = l.host.getBoundingClientRect()
  const scale = rect.width / l.width || 1
  const [halfX, halfY] = [l.width / 2, l.height / 2]
  const x = (pointer.x - rect.left - rect.width / 2) / scale
  const y = (rect.top + rect.height / 2 - pointer.y) / scale
  const distance = Math.hypot(Math.max(Math.abs(x) - halfX, 0), Math.max(Math.abs(y) - halfY, 0))
  const t = clamp(1 - distance / PROXIMITY, 0, 1)
  const near = t * t * (3 - 2 * t)
  if (!near) return null
  const nearest = loopPosition(x, y, halfX, halfY, l.r)
  if (distance > 0) return { spot: nearest, near }
  const depth = clamp(Math.min(halfX - Math.abs(x), halfY - Math.abs(y)) / (halfY * 0.8), 0, 1)
  const sway = restSpot(l) - (x / halfX) * 0.06 - (y / halfY) * 0.02
  const offset = sway - nearest - Math.round(sway - nearest)
  return { spot: wrap(nearest + offset * depth * depth * (3 - 2 * depth)), near }
}
function draw(l: Light) {
  const { gl, canvas, u } = renderer!
  const { width: w, height: h } = l.canvas
  if (canvas.width < w || canvas.height < h) {
    canvas.width = Math.max(canvas.width, w)
    canvas.height = Math.max(canvas.height, h)
  }
  const [halfX, halfY] = [l.width / 2, l.height / 2]
  const [rimX, rimY] = rimPoint(l.spot, halfX, halfY, l.r)
  const reach = Math.max(Math.hypot(rimX, rimY), 0.0001)
  const pull = 1 - Math.min(0.35 * halfY, reach) / reach
  gl.viewport(0, 0, w, h)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.uniform2f(u.uCenter, w / 2, h / 2)
  gl.uniform2f(u.uHalf, halfX * l.ratio, halfY * l.ratio)
  gl.uniform1f(u.uRadius, l.r * l.ratio)
  gl.uniform1f(u.uPx, l.ratio)
  gl.uniform1f(u.uSpot, l.spot)
  gl.uniform2f(u.uEntry, rimX * pull * l.ratio, rimY * pull * l.ratio)
  gl.uniform3fv(u.uLineColor, LINE)
  gl.uniform3fv(u.uBaseColor, BASE)
  gl.uniform1f(u.uIntensity, l.level + l.press * 0.8)
  gl.uniform2f(u.uWindow, SHINE_SIZE / 360 + l.press * 0.06, SHINE_FADE / 360 + 0.0001)
  gl.uniform1f(u.uThickness, THICKNESS)
  gl.uniform1f(u.uGlow, GLOW)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  l.ctx.clearRect(0, 0, w, h)
  l.ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h)
  l.host.setAttribute('data-lit', '')
}
function frame(now: number) {
  raf = 0
  if (!renderer) return
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
  last = now
  let busy = false
  for (const l of lights.values()) {
    if (!l.visible) continue
    const target = aim(l)
    if (!target && !l.dirty && !l.moving && Math.abs(l.level - IDLE) < 0.002) continue
    if (!l.ready) [l.spot, l.level, l.ready] = [restSpot(l), IDLE, true]
    let diff = (target ? target.spot : restSpot(l)) - l.spot
    diff -= Math.round(diff)
    l.spot = wrap(l.spot + diff * (1 - Math.exp(-dt * 8)))
    const level = IDLE + (1 - IDLE) * (target ? target.near : 0)
    l.level += (level - l.level) * (1 - Math.exp(-dt * 7))
    l.press *= Math.exp(-dt * 5)
    l.dirty = false
    draw(l)
    l.moving = Math.abs(diff) > 0.0002 || Math.abs(level - l.level) > 0.001 || l.press > 0.002
    busy ||= l.moving
  }
  if (busy) wake()
  else last = 0
}

const move = (e: PointerEvent) => { [pointer.x, pointer.y, pointer.known] = [e.clientX, e.clientY, true]; wake() }
const leave = () => { pointer.known = false; for (const l of lights.values()) l.moving = l.ready; wake() }
const lift = (e: PointerEvent) => { if (e.pointerType !== 'mouse') leave() }
const down = (e: PointerEvent) => {
  const host = (e.target as Element | null)?.closest?.('.btn')
  const l = host && lights.get(host)
  if (l && !(l.host as HTMLButtonElement).disabled) [l.press, l.dirty] = [1, true]
  move(e)
}
let sizes: ResizeObserver
let sight: IntersectionObserver
function listen(on: boolean) {
  const f = on ? 'addEventListener' : 'removeEventListener'
  window[f]('pointermove', move as EventListener, { passive: true })
  window[f]('pointerdown', down as EventListener, { passive: true })
  window[f]('pointerup', lift as EventListener, { passive: true })
  window[f]('pointercancel', lift as EventListener, { passive: true })
  document.documentElement[f]('pointerleave', leave)
  if (!on) return
  sizes ??= new ResizeObserver((entries) => {
    for (const e of entries) {
      const l = lights.get(e.target)
      if (!l) continue
      const box = e.borderBoxSize?.[0]
      l.width = Math.max(1, box ? box.inlineSize : l.host.offsetWidth)
      l.height = Math.max(1, box ? box.blockSize : l.host.offsetHeight)
      l.ratio = Math.min(window.devicePixelRatio || 1, 3)
      l.r = Math.min(parseFloat(getComputedStyle(l.host).borderTopLeftRadius) || 0, l.width / 2, l.height / 2)
      l.canvas.width = Math.round((l.width + PAD * 2) * l.ratio)
      l.canvas.height = Math.round((l.height + PAD * 2) * l.ratio)
      l.dirty = true
    }
    wake()
  })
  sight ??= new IntersectionObserver((entries) => {
    for (const e of entries) { const l = lights.get(e.target); if (l) [l.visible, l.dirty] = [e.isIntersecting, true] }
    wake()
  })
}

export function Shine() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const host = canvas.parentElement!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    if (!lights.size) listen(true)
    start()
    lights.set(host, { host, canvas, ctx, width: 1, height: 1, ratio: 1, r: 0, spot: 0, level: 0, press: 0, ready: false, dirty: true, moving: false, visible: false })
    sizes.observe(host)
    sight.observe(host)
    return () => {
      lights.delete(host)
      sizes.unobserve(host)
      sight.unobserve(host)
      host.removeAttribute('data-lit')
      if (!lights.size) listen(false)
    }
  }, [])
  return <canvas ref={ref} className="shine" aria-hidden="true" />
}
