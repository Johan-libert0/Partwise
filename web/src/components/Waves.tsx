// The background of the whole site: one field of lines behind every page, the sidebar and both versions.
// What has to cover something else, such as the top bar over a scrolled page, shows the same lines through a <Lines />.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import LineWaves, { link, type Paint, type Shader } from './LineWaves.jsx'

let field: HTMLCanvasElement | null = null
let painter: Paint | null = null
let asked = 0
const subs = new Set<() => void>()
/** Asks for a frame. Only matters when the lines stand still, for people who prefer less motion. */
const ask = () => {
  asked++
  subs.forEach((f) => f())
}
const listeners = new Set<(field: HTMLCanvasElement, paint: Paint) => void>()
/** Called with every finished frame. */
export function onLines(f: (field: HTMLCanvasElement, paint: Paint) => void) {
  listeners.add(f)
  ask()
  return () => { listeners.delete(f) }
}
/** What paints the newest frame, its size, and how much of its height is on screen: on phones it is as tall as the screen without the address bar. */
export const lines = () => (field?.isConnected && painter && field.width > 1 ? { paint: painter, wide: field.width, high: field.height, share: window.innerHeight / field.clientHeight } : null)
const drawn = (canvas: HTMLCanvasElement, paint: Paint) => {
  field = canvas
  painter = paint
  listeners.forEach((f) => f(canvas, paint))
}

export function Waves({ light }: { light: boolean }) {
  useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => asked)
  return (
    <div className="waves" aria-hidden="true">
      <LineWaves color1="#ffffff" color2="#ffffff" color3="#ffffff" speed={0.3} lineCount={72} lineWidth={1.3} highlight={1} warpIntensity={1} rotation={-33} opacity={0.12} enableMouseInteraction lightMode={light} onDraw={drawn} />
    </div>
  )
}

/** A still picture of the lines on a dark background, for a picture that leaves the site. */
export function linesPicture(w: number, h: number): HTMLCanvasElement | null {
  const now = lines()
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const gl = now && c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  const shader = gl && link(gl)
  if (!now || !gl || !shader) return null
  now.paint(gl, shader, [0, now.high - h], false)
  return c
}

/** The part of the field that lies behind its parent, drawn on the parent's own background. `dark`: always on a dark background. */
export function Lines({ dark }: { dark?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    let gl: WebGL2RenderingContext | null = null
    let shader: Shader | null | undefined
    const draw = (from: HTMLCanvasElement, paint: Paint) => {
      const b = c.getBoundingClientRect()
      const scale = from.width / from.clientWidth
      const [w, h] = [Math.round(b.width * scale), Math.round(b.height * scale)]
      if (!w || !h || !Number.isFinite(scale)) return // not shown
      if (shader === undefined) {
        gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true })
        shader = gl && link(gl)
      }
      if (!gl || !shader || gl.isContextLost()) return
      if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h]
      paint(gl, shader, [b.left * scale, from.height - b.top * scale - h], !dark && document.documentElement.dataset.theme !== 'dark')
    }
    const stop = onLines(draw)
    const size = new ResizeObserver(ask)
    size.observe(c)
    return () => {
      stop()
      size.disconnect()
      setTimeout(() => { if (!c.isConnected) gl?.getExtension('WEBGL_lose_context')?.loseContext() }) // browsers allow only about 16
    }
  }, [dark])
  return <canvas ref={ref} className="wave-part" aria-hidden="true" />
}
