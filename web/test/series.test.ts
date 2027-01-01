import { expect, test } from 'vitest'
import { lasted, limits, sample, stepFor, totals } from '../src/lib/series.ts'

const H = 3600
test('a chart point is the last real value before it, never a made-up one', () => {
  const pts = [{ time: 1000 * H + 100, value: 10 }, { time: 1010 * H, value: 12 }, { time: 1010 * H + 5, value: 11 }]
  const s = sample(pts, 0, 1020 * H)
  expect(s[0]).toMatchObject({ time: 1000 * H + 100, value: 10 })
  expect(s[s.length - 1]).toMatchObject({ time: 1020 * H, value: 11, label: 'Now' })
  expect(s.length).toBeLessThanOrEqual(62)
  for (const x of s) expect(x.value).toBe([...pts].reverse().find((p) => p.time <= x.time)!.value)
  expect(sample([], 0, 5)).toEqual([])
  expect(sample(pts, 0, 5)).toEqual([])
  expect(sample(pts, 1015 * H, 1020 * H).every((x) => x.value === 11)).toBe(true)
})
test('traded totals add up and quiet hours are zero', () => {
  const now = 10_000 * H + 1200
  const { step, samples } = totals([{ time: now - 5 * H, value: 3 }, { time: now - 5 * H + 1, value: 4 }, { time: now, value: 2 }], now)
  expect(step).toBe(H)
  expect(samples.length).toBeGreaterThanOrEqual(24)
  expect(samples.reduce((a, s) => a + s.value, 0)).toBe(9)
  expect(samples[samples.length - 1].value).toBe(2)
  expect(samples.filter((s) => s.value === 0).length).toBe(samples.length - 2)
  const long = totals([{ time: now - 40 * 24 * H, value: 1 }, { time: now, value: 1 }], now)
  expect(long.step).toBe(24 * H)
  expect(long.samples.reduce((a, s) => a + s.value, 0)).toBe(2)
})
test('scale limits hold every value and stay easy to read', () => {
  for (const v of [[385, 391.2], [0.38, 0.5], [-39.65, 12], [48_304, 48_304], [0, 0], [0.0004, 0.00041], [0.97, 1]]) {
    const [lo, hi] = limits(v, 1e9)
    expect(lo).toBeLessThanOrEqual(Math.min(...v))
    expect(hi).toBeGreaterThanOrEqual(Math.max(...v))
    if (v[0] >= 0) expect(lo).toBeGreaterThanOrEqual(0)
  }
  expect(limits([0.9, 1], 1)[1]).toBe(1)
  expect(stepFor(24 * H, 48)).toBe(1800)
  expect([lasted(90), lasted(2 * H), lasted(48 * H)]).toEqual(['2 min', '2 h', '2 d'])
})
