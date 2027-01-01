// Prepares real records for the charts, which draw evenly spaced points.
import { valueAt, type PricePoint } from './book.ts'

export type Sample = PricePoint & { label: string }
const HOUR = 3600
const DAY = 24 * HOUR
const STEPS = [60, 120, 300, 600, 900, 1800, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 30 * DAY]
export const stepFor = (span: number, most: number) => STEPS.find((s) => span / s <= most) ?? STEPS[STEPS.length - 1]

const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', o)
const [clock, day, both] = [part({ hour: '2-digit', minute: '2-digit' }), part({ day: 'numeric', month: 'short', year: 'numeric' }), part({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })]
export const stamp = (time: number, step: number, span: number) => (step >= DAY ? day : span <= DAY ? clock : both).format(time * 1000).replace(',', '')
/** Starts of the local hours or days, so that labels read 14:00 and not 13:47. */
const align = (time: number, step: number) => {
  const off = new Date(time * 1000).getTimezoneOffset() * 60
  return Math.floor((time - off) / step) * step + off
}

/** The value that applied at each moment: the last one recorded before it. Nothing is invented between records. */
export function sample(points: PricePoint[], from: number, to: number, most = 60): Sample[] {
  if (!points.length || to < points[0].time) return []
  const start = Math.max(from, points[0].time)
  const step = stepFor(to - start, most)
  const times = [start]
  for (let t = align(start, step) + step; t < to; t += step) times.push(t)
  if (to > start) times.push(to)
  return times.map((time, i) => ({ time, value: valueAt(points, time)!, label: i === times.length - 1 ? 'Now' : stamp(time, step, to - start) }))
}
/** Totals for each hour or day, zero where nothing happened. */
export function totals(events: PricePoint[], now: number, most = 48): { step: number; samples: Sample[] } {
  const from = Math.min(now - DAY + HOUR, events[0]?.time ?? now)
  const step = Math.max(HOUR, stepFor(now - from, most))
  const samples: Sample[] = []
  for (let t = align(from, step); t <= now; t += step) samples.push({ time: t, value: 0, label: stamp(t, step, now - from) })
  for (const e of events) {
    const i = samples.findLastIndex((s) => s.time <= e.time)
    if (i >= 0) samples[i].value += e.value
  }
  return { step, samples }
}
/** Round scale limits that hold every value: bottom, middle and top are easy to read. */
export function limits(values: number[], cap = Infinity): [number, number] {
  if (!values.length) return [0, 1]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const need = Math.max(hi - lo, Math.abs(hi) * 0.01, 1e-9)
  for (let e = Math.floor(Math.log10(need / 2)); ; e++) {
    for (const m of [1, 1.5, 2, 3, 4, 5, 6, 8]) {
      const step = m * 10 ** e
      const unit = (m < 3 ? 0.2 : 1) * 10 ** e
      let bottom = Math.floor((lo - need * 0.04) / unit) * unit
      if (lo >= 0) bottom = Math.max(0, bottom)
      if (bottom + 2 * step >= hi + need * 0.04) return bottom + 2 * step > cap && hi <= cap ? [Math.max(0, cap - 2 * step), cap] : [bottom, bottom + 2 * step]
    }
  }
}
export function lasted(seconds: number): string {
  if (seconds < HOUR) return `${Math.max(1, Math.round(seconds / 60))} min`
  if (seconds < DAY) return `${Math.round(seconds / HOUR)} h`
  return `${Math.round(seconds / DAY)} d`
}
