// Moves between the site's pages by scrolling: past the end of a page the next one flows in, above its start the previous one.
// The movement is React Bits LiquidDrag's: the same spring while it is held, momentum on release, thresholds and duration.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { snapshot, STILL, styles } from '../lib/snapshot.ts'
import { createLiquid, type Liquid } from './liquid.ts'
import { lines, onLines } from './Waves.tsx'

const DURATION = 0.85
const ADVANCE = 0.15 // of the screen's height; less than this springs back
const QUIET = 140 // ms without a wheel event: the gesture is over
const HOLD = 240 // ms the liquid waits for the next notch of a mouse wheel before it lets go
const DWELL = 350 // ms at the end of a page before the same sweep of the wheel or trackpad can go further
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const root = () => document.documentElement
const end = () => Math.max(0, root().scrollHeight - window.innerHeight)
const atEdge = (step: number) => (step > 0 ? window.scrollY >= end() - 2 : window.scrollY <= 1)
/** Something inside the page that still has room to scroll, or that uses the gesture itself, goes first. */
function busyInside(target: EventTarget | null, step: number) {
  if (document.querySelector('dialog[open], .shell[data-open="true"]')) return true
  for (let e = target instanceof Element ? target : null; e && e !== document.body; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY) && (step > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : e.scrollTop > 0)) return true
  }
  return false
}

/** Lays out a neighbouring page unseen, takes its picture, and goes. It has its own document tree, so nothing on the visible page can meet it. */
function Preview({ children, bottom, onReady }: { children: ReactNode; bottom: boolean; onReady: (page: HTMLCanvasElement | null) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [inside, setInside] = useState<HTMLElement | null>(null)
  const done = useRef(onReady)
  done.current = onReady
  useEffect(() => {
    let live = true
    void (async () => {
      const css = await styles()
      if (!live || !host.current) return
      const tree = shadows.get(host.current) ?? host.current.attachShadow({ mode: 'closed' })
      shadows.set(host.current, tree)
      const style = document.createElement('style')
      style.textContent = `${css}${STILL} * { view-transition-name: none !important; } .snap-root > body { overflow: visible; } .frame { position: absolute; inset: 0; overflow: hidden; }`
      const html = document.createElement('html')
      html.className = 'snap-root'
      if (root().dataset.theme) html.dataset.theme = root().dataset.theme
      const [body, frame] = [document.createElement('body'), document.createElement('div')]
      frame.className = 'frame'
      body.append(frame)
      html.append(body)
      tree.replaceChildren(style, html)
      setInside(frame)
      const until = performance.now() + 6_000
      while (live && performance.now() < until && (!frame.querySelector('h1') || frame.querySelector('.skeleton'))) await wait(60)
      await wait(350) // charts and button light draw a moment after their data
      const shell = frame.querySelector<HTMLElement>('.shell')
      if (!live || !shell) return
      if (bottom) frame.scrollTop = frame.scrollHeight
      await wait(60)
      const page = await snapshot(shell, frame.scrollTop).catch(() => null)
      if (live) done.current(page)
    })()
    return () => { live = false }
  }, []) // eslint-disable-line
  return <div ref={host} className="preview" aria-hidden="true" inert>{inside && createPortal(children, inside)}</div>
}
const shadows = new WeakMap<Element, ShadowRoot>()

export default function LiquidPages({ path, next, prev, look, preview }: {
  path: string; next?: string; prev?: string
  /** Changes when pictures taken earlier no longer match, such as another theme or a folded menu. */
  look: string
  /** The whole site as it looks on another page. */
  preview: (path: string) => ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const go = useNavigate()
  const [wanted, setWanted] = useState<{ down: boolean; up: boolean }>({ down: false, up: false })
  const [round, setRound] = useState(0) // pictures are taken again after a while, as prices move
  const pages = useRef<{ down?: HTMLCanvasElement | null; up?: HTMLCanvasElement | null; here?: HTMLCanvasElement }>({})
  const latest = useRef({ path, next, prev, go })
  latest.current = { path, next, prev, go }
  // The new page is at its start, or at its end when coming from below, before it is first drawn.
  const arriving = useRef(0)
  useLayoutEffect(() => {
    if (arriving.current) window.scrollTo({ top: arriving.current > 0 ? 0 : end(), behavior: 'instant' })
    arriving.current = 0
  }, [path])
  const engine = useRef<{ near: () => void; ready: () => void } | null>(null)

  // New page, theme or size: earlier pictures are worthless.
  const base = `${path}|${look}`
  const key = `${base}|${round}`
  const [seen, setSeen] = useState(key)
  if (seen !== key) {
    setSeen(key)
    setWanted({ down: false, up: false })
  }
  useEffect(() => { pages.current = {} }, [base])
  useEffect(() => {
    const t = setTimeout(() => engine.current?.near(), 500)
    return () => clearTimeout(t)
  }, [key])

  useEffect(() => {
    const surface = canvas.current!
    let liquid: Liquid | null | undefined
    let frame = 0, last = 0
    let position = 0, target = 0, velocity = 0, pointerX = 0.5
    let step = 0 // 1 towards the next page, -1 towards the previous one, 0 at rest
    let held = false
    let tween: { from: number; to: number; start: number; length: number; momentum: number | null } | null = null
    let landing = false // the address has changed and the liquid is finishing
    let want = 0 // a finished gesture whose picture is not there yet
    let wantTimer = 0
    let stop = false

    const to = (s: number) => (s > 0 ? latest.current.next : s < 0 ? latest.current.prev : undefined)
    const picture = (s: number) => (s > 0 ? pages.current.down : pages.current.up)
    const show = (on: boolean) => { surface.style.visibility = on ? 'visible' : 'hidden' }

    // --- the picture of this page
    let hereTimer = 0, hereAt = 0
    let taking: Promise<void> | null = null
    const here = () => (taking ??= (async () => {
      const shell = document.querySelector<HTMLElement>('.shell')
      if (shell) pages.current.here = await snapshot(shell, window.scrollY).catch(() => undefined)
      hereAt = performance.now()
      taking = null
      prime()
    })())
    /** The newest lines behind the pages. */
    const behind = () => {
      const now = lines()
      if (now) liquid?.behind(now, root().dataset.theme !== 'dark', getComputedStyle(root()).getPropertyValue('--canvas').trim())
    }
    const stopLines = onLines(() => { if (step) behind() })
    /** Hands the pictures to the graphics card ahead of time, so that the first movement starts at once. */
    const prime = () => {
      const [mine, other] = [pages.current.here, picture(atEdge(1) && to(1) ? 1 : -1)]
      if (step || landing || !mine || !other || mine.width !== other.width || mine.height !== other.height) return
      if (liquid === undefined || liquid?.lost) liquid = createLiquid(surface)
      const down = other === pages.current.down
      liquid?.load(down ? 0 : 1, mine)
      liquid?.load(down ? 1 : 0, other)
      behind()
      liquid?.draw(down ? 0 : 1, 0, 0.5)
    }
    /** Keeps a fresh picture while the reader is at either end, so the liquid starts without a pause. */
    const refresh = (delay = 160) => {
      clearTimeout(hereTimer)
      if (step || landing || calm.matches) return
      hereTimer = window.setTimeout(() => {
        if (step || landing || document.hidden || !((atEdge(1) && to(1)) || (atEdge(-1) && to(-1)))) return
        void here()
      }, Math.max(delay, 2_500 - (performance.now() - hereAt) - (pages.current.here ? 0 : 2_500)))
    }
    const changed = new MutationObserver(() => { if (!step && !landing) refresh(300) })
    const shell = document.querySelector('.shell')
    if (shell) changed.observe(shell, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'value', 'data-on', 'aria-pressed', 'aria-expanded'] })

    let nearTimer = 0
    const near = () => {
      clearTimeout(nearTimer)
      if (stop || calm.matches || landing) return
      if (document.querySelector('.main .skeleton')) {
        nearTimer = window.setTimeout(near, 400) // still loading: a picture now would show grey boxes
        return
      }
      const room = window.innerHeight * 0.9
      const down = !!to(1) && window.scrollY >= end() - room
      const up = !!to(-1) && window.scrollY <= room
      setWanted((w) => ((down && !w.down) || (up && !w.up) ? { down: w.down || down, up: w.up || up } : w))
      refresh()
    }

    // --- movement, as in the original
    const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) } }
    function tick(now: number) {
      frame = 0
      const dt = clamp((now - last) / 1000, 0.001, 0.05)
      last = now
      const before = position
      if (held) {
        const offset = position - target
        const decay = Math.exp(-20 * dt)
        const travel = (velocity + 20 * offset) * dt
        position = target + (offset + travel) * decay
        velocity = (velocity - 20 * travel) * decay
      } else if (tween) {
        const t = tween.length <= 0 ? 1 : clamp((now - tween.start) / tween.length, 0, 1)
        let ease = t * t * (3 - 2 * t)
        if (tween.momentum !== null) {
          const slope = 1 - tween.momentum
          ease = (1 - (1 + 7 * t * slope) * Math.exp(-7 * t)) / (1 - (1 + 7 * slope) * Math.exp(-7))
        }
        position = tween.from + (tween.to - tween.from) * ease
        velocity += ((position - before) / dt - velocity) * (1 - Math.exp(-dt / 0.035))
        if (t === 1) {
          position = target = tween.to
          velocity = 0
          tween = null
        }
      }
      const progress = clamp(step > 0 ? position : 1 + position, 0, 1)
      liquid?.draw(progress, velocity, pointerX)
      if (held || tween) wake()
      else if (!landing) rest()
    }
    function rest() {
      step = position = target = velocity = 0
      show(false)
      refresh()
    }
    /** Lays the liquid over the page. False if a picture is missing. */
    function begin(s: number) {
      const [mine, other] = [pages.current.here, picture(s)]
      if (liquid === undefined || liquid?.lost) liquid = createLiquid(surface)
      if (!liquid || !mine || !other || mine.width !== other.width || mine.height !== other.height) return false
      liquid.load(s > 0 ? 0 : 1, mine)
      liquid.load(s > 0 ? 1 : 0, other)
      behind()
      step = s
      liquid.draw(s > 0 ? 0 : 1, 0, pointerX)
      show(true)
      return true
    }
    function release(advance: boolean, momentum: boolean) {
      held = false
      const s = step
      const goal = advance ? s : 0
      const lead = target - position
      target = goal
      const distance = Math.min(1, Math.abs(goal - position))
      tween = { from: position, to: goal, start: performance.now(), length: distance ? DURATION * (momentum ? 800 : 1000 * Math.sqrt(distance)) : 0, momentum: momentum && distance ? clamp((1.38 * lead) / (goal - position), 0, 1) : null }
      last = performance.now()
      wake()
      if (advance) void land(s, true)
    }
    /** Takes hold of the liquid while it moves, as in the original. */
    function grab() {
      tween = null
      held = true
      velocity = 0
      target = position
    }
    /** Opens the page underneath, at its start, or at its end when coming from below, and lifts the liquid when both are ready. */
    async function land(s: number, covered: boolean) {
      const goal = to(s)
      if (!goal) return
      landing = true
      want = 0
      clearTimeout(wantTimer)
      arriving.current = s
      latest.current.go(goal, { preventScrollReset: true })
      const until = performance.now() + (covered ? 3_000 : 8_000)
      let still = 0, tall = -1
      while (!stop && performance.now() < until) {
        await new Promise(requestAnimationFrame)
        if (latest.current.path !== goal) continue
        const at = s > 0 ? 0 : end()
        if (Math.abs(window.scrollY - at) > 1) window.scrollTo({ top: at, behavior: 'instant' })
        const loading = !document.querySelector('.main h1') || !!document.querySelector('.main .skeleton')
        still = !loading && tall === root().scrollHeight ? still + 1 : 0
        tall = root().scrollHeight
        if (still > 4 && !tween) break
      }
      landing = false
      quiet = performance.now()
      if (!tween) rest()
      near()
    }
    /** A whole step at once, for keys and for a gesture that had to wait for its picture. */
    function leap(s: number) {
      if (step || landing || !to(s)) return
      if (calm.matches) return void land(s, false)
      pointerX = 0.5
      if (begin(s)) return release(true, false)
      if (want === s) return
      want = s
      setWanted((w) => ({ down: w.down || s > 0, up: w.up || s < 0 }))
      if (!pages.current.here) void here().then(retry)
      clearTimeout(wantTimer)
      // Without WebGL, or if a picture fails, the page still changes.
      wantTimer = window.setTimeout(() => { if (want === s) void land(s, false) }, liquid === null ? 0 : 3_500)
    }
    function retry() {
      const s = want
      if (!s) return
      want = 0
      if (picture(s) && pages.current.here) leap(s)
      else want = s
    }
    engine.current = { near, ready: () => { prime(); retry() } }

    // --- wheel and trackpad
    let wheelAt = 0, arrived = 0, total = 0, idle = 0
    let quiet = 0 // when the page last changed: the rest of the same sweep does nothing, for a second at most
    const settle = () => {
      if (!held) return
      release(Math.abs(target) > ADVANCE, true)
    }
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return
      const now = e.timeStamp // when the wheel turned: a busy computer may deliver it later
      const gap = now - wheelAt
      wheelAt = now
      const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1)
      if (landing) return e.preventDefault()
      if (tween && step) grab() // caught again on its way back
      if (held) {
        e.preventDefault()
        pointerX = e.clientX / root().clientWidth
        target = clamp(target + dy / window.innerHeight, Math.min(0, step), Math.max(0, step))
        clearTimeout(idle)
        if (Math.abs(target) > 0.4) settle()
        else idle = window.setTimeout(settle, HOLD)
        return wake()
      }
      if (now > quiet && (gap > QUIET || now - quiet > 1_000)) quiet = 0
      if (quiet) return e.preventDefault()
      if (!dy || Math.abs(e.deltaX) > Math.abs(dy)) return
      const s = Math.sign(dy)
      if (!to(s) || !atEdge(s) || busyInside(e.target, s)) { arrived = total = 0; return }
      // The sweep that brought the reader here has to pause or persist before it moves the page itself.
      if (gap > QUIET) arrived = -1
      else if (!arrived) arrived = now
      e.preventDefault() // nothing left to scroll here, and a late scroll would move the next page
      if (arrived > 0 && now - arrived < DWELL) return
      pointerX = e.clientX / root().clientWidth
      total = Math.sign(total) === s && gap < 1_000 ? total + dy : dy
      if (!calm.matches && begin(s)) {
        // The pictures can become ready in the middle of a sweep: what was scrolled until then counts too.
        const whole = want === s || Math.abs(total) / window.innerHeight > 0.4
        target = clamp(total / window.innerHeight, Math.min(0, s), Math.max(0, s))
        total = want = 0
        clearTimeout(wantTimer)
        if (whole) return release(true, false)
        held = true
        idle = window.setTimeout(settle, HOLD)
        return wake()
      }
      if (Math.abs(total) / window.innerHeight > ADVANCE) { total = 0; leap(s) }
    }

    // --- touch
    let touch: { id: number; x: number; y: number; time: number; speed: number; decided: boolean; own: boolean; can: { down: boolean; up: boolean }; target: EventTarget | null; moved: number; base: number } | null = null
    const touchstart = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        if (held) release(false, true)
        touch = null
        return
      }
      const t = e.touches[0]
      touch = { id: t.identifier, x: t.clientX, y: t.clientY, time: e.timeStamp, speed: 0, decided: false, own: false, can: { down: atEdge(1), up: atEdge(-1) }, target: e.target, moved: 0, base: 0 }
      if (tween && step && !landing) {
        grab()
        Object.assign(touch, { decided: true, own: true, base: position })
      }
    }
    const touchmove = (e: TouchEvent) => {
      if (!touch) return
      const t = [...e.touches].find((x) => x.identifier === touch!.id)
      if (!t) return
      if (landing) { if (e.cancelable) e.preventDefault(); return }
      const [dx, dy] = [touch.x - t.clientX, touch.y - t.clientY]
      if (!touch.decided) {
        if (!dx && !dy) return
        touch.decided = true
        const s = Math.sign(dy)
        touch.own = Math.abs(dy) > Math.abs(dx) && !!to(s) && (s > 0 ? touch.can.down : touch.can.up) && !busyInside(touch.target, s)
        if (touch.own) {
          pointerX = t.clientX / root().clientWidth
          held = !calm.matches && begin(s)
        }
      }
      if (!touch.own) return
      if (e.cancelable) e.preventDefault()
      const moved = touch.base + dy / window.innerHeight
      const speed = ((moved - touch.moved) * 1000) / Math.max(8, e.timeStamp - touch.time)
      touch.speed = 0.4 * touch.speed + 0.6 * speed
      touch.time = e.timeStamp
      touch.moved = moved
      if (!held) return
      pointerX = t.clientX / root().clientWidth
      target = clamp(moved, Math.min(0, step), Math.max(0, step))
      wake()
    }
    const touchend = (e: TouchEvent) => {
      if (!touch || [...e.touches].some((x) => x.identifier === touch!.id)) return
      const { own, moved, speed, time } = touch
      touch = null
      if (!own) return
      const flick = e.timeStamp - time < 100 && Math.abs(speed) > 0.55 && Math.abs(moved) > 0.025 && Math.sign(speed) === Math.sign(moved)
      const advance = e.type === 'touchend' && (Math.abs(moved) > ADVANCE || flick)
      if (held) release(advance && Math.sign(moved) === step, true)
      else if (advance) leap(Math.sign(moved))
    }

    // --- the keys that scroll a page
    const keydown = (e: KeyboardEvent) => {
      const s = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey) ? -1 : 0
      if (!s || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as Element
      if (el.closest('input, textarea, select, [role="slider"], [contenteditable], dialog') || (e.key === ' ' && el.closest('button, a'))) return
      if (!to(s) || !atEdge(s) || busyInside(el, s)) return
      e.preventDefault()
      if (!e.repeat) leap(s)
    }

    const scroll = () => {
      if (step || landing) return
      pages.current.here = undefined
      if (!atEdge(1) && !atEdge(-1)) arrived = 0
      near()
    }
    let width = window.innerWidth
    const resize = () => {
      pages.current.here = undefined
      if (window.innerWidth !== width) { width = window.innerWidth; setRound((n) => n + 1) }
      else refresh(400)
    }
    const again = window.setInterval(() => { if (!step && !landing && !want && !document.hidden) setRound((n) => n + 1) }, 45_000)
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('touchstart', touchstart, { passive: true })
    window.addEventListener('touchmove', touchmove, { passive: false })
    window.addEventListener('touchend', touchend, { passive: true })
    window.addEventListener('touchcancel', touchend, { passive: true })
    window.addEventListener('keydown', keydown)
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', resize)
    return () => {
      stop = true
      engine.current = null
      changed.disconnect()
      stopLines()
      cancelAnimationFrame(frame)
      for (const t of [hereTimer, wantTimer, nearTimer, idle]) clearTimeout(t)
      clearInterval(again)
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('touchstart', touchstart)
      window.removeEventListener('touchmove', touchmove)
      window.removeEventListener('touchend', touchend)
      window.removeEventListener('touchcancel', touchend)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const taken = useCallback((side: 'down' | 'up', page: HTMLCanvasElement | null) => {
    pages.current[side] = page
    setTimeout(() => engine.current?.ready())
    setShot((s) => ({ ...s, [side]: true }))
  }, [])
  const [shot, setShot] = useState<{ down?: boolean; up?: boolean }>({})
  useEffect(() => setShot({}), [key])
  return (
    <>
      <canvas ref={canvas} className="liquid" aria-hidden="true" style={{ visibility: 'hidden' }} />
      {next && wanted.down && !shot.down && <Preview key={`${key}>`} bottom={false} onReady={(p) => taken('down', p)}>{preview(next)}</Preview>}
      {prev && wanted.up && !shot.up && (shot.down || !next || !wanted.down) && <Preview key={`${key}<`} bottom onReady={(p) => taken('up', p)}>{preview(prev)}</Preview>}
    </>
  )
}
