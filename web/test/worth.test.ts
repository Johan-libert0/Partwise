import { expect, test } from 'vitest'
import type { News } from '../src/lib/data.ts'
import { limits } from '../src/lib/series.ts'
import { answers, marks, move, place } from '../src/lib/worth.ts'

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
