import { expect, test } from 'vitest'
import type { News } from '../src/lib/data.ts'
import { limits } from '../src/lib/series.ts'
import type { Row } from '../src/lib/history.ts'
import { answers, marks, move, place, WEEK, week, whose } from '../src/lib/worth.ts'

const item = (at: number, title: string, type: News['type'] = 'filing'): News => ({ id: title, assets: ['TSLA'], title, publisher: '', url: `https://x/${title}`, at: new Date(at * 1000).toISOString(), type })
const times = Array.from({ length: 11 }, (_, i) => 1000 + i * 100)

test('a market needs $50 before it gives an answer', () => {
  expect([0, 49.99, 50, 238].map((valueUsd) => answers({ valueUsd }))).toEqual([false, false, true, true])
})
test('events are placed in time, also where the steps are uneven', () => {
  expect([900, 1000, 1550, 2000, 9999].map((t) => place(times, t))).toEqual([0, 0, 0.55, 1, 1])
  expect(place([0, 10, 100, 200], 55)).toBeCloseTo(0.5)
})
test('results are marked before other events, and marks keep their distance', () => {
  const got = marks([item(1490, 'a story', 'news'), item(1500, 'Tesla reported financial results (form 8-K)'), item(1900, 'Tesla changed its bylaws (form 8-K)'), item(500, 'too early'), item(2500, 'too late')], times, 0.16)
  expect(got.map((m) => [m.label, +m.at.toFixed(2)])).toEqual([['Company results', 0.5], ['Company filing', 0.9]])
  expect(marks([item(1500, 'x')], [], 0.1)).toEqual([])
})
test('the change is told in points', () => {
  expect(move(0.151, 0.112, true)).toEqual({ up: true, text: '▲ 3.9 points in 30 days' })
  expect(move(0.14, 0.15, false)).toEqual({ up: false, text: '▼ 1.0 point since it opened' })
  expect(move(0.15, 0.1502, true)).toEqual({ up: null, text: 'Unchanged in 30 days' })
})
test('a chart without values still gets a scale', () => expect(limits([])).toEqual([0, 1]))

const E = 10n ** 18n
const half = [E / 2n, E / 2n]
const sync = (id: number, time: number, a: bigint, b: bigint) => ({ type: 'sync', id, time, reserves: [a * E, b * E], sets: E }) as unknown as Row
const market = (id: number, valueUsd: number, createdAt: number, share: number) => ({ id, valueUsd, createdAt, weights: half, parts: [{ index: 0, share }, { index: 1, share: 1 - share }] })
test('the weekly report: seven days, most money first, small markets left out, the biggest change on top', () => {
  const now = 10 * WEEK
  // Market 0 moved only before the week. Market 1 opened in it and moved. Market 2 is too small.
  const rows = [sync(0, 1000, 1n, 1n), sync(0, 2 * WEEK, 1n, 3n), sync(1, now - 5000, 1n, 1n), sync(1, now - 100, 2n, 3n), sync(2, 500, 1n, 1n), sync(2, now - 50, 1n, 9n)]
  const w = week([market(1, 60, now - 5000, 0.6), market(0, 100, 1000, 0.75), market(2, 49, 500, 0.9)], rows, now)
  expect(w.list.map((x) => x.m.id)).toEqual([0, 1])
  expect(w.list[0].change).toBeNull()
  expect(w.top!.m.id).toBe(1)
  expect(w.top!.by).toBeCloseTo(0.1)
  expect(w.top!.whole).toBe(false)
  expect([w.left, w.from]).toEqual([1, now - WEEK])
  expect(week([market(1, 60, now - 5000, 0.6)], rows, now).from).toBe(now - 5000)
  expect(week([market(2, 49, 500, 0.9)], rows, now)).toMatchObject({ list: [], top: null, left: 1 })
})
test('a change over the week says seven days, and names take the right ending', () => {
  expect(move(0.02, 0, true, 7).text).toBe('▲ 2.0 points in 7 days')
  expect([whose('Launch'), whose('Optimus robots')]).toEqual(['Launch’s', 'Optimus robots’'])
})
