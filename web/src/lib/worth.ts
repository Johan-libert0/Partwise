// "What is it worth?": the answer, and the events marked on its chart.
import { shareHistory, valueAt } from './book.ts'
import type { News } from './data.ts'
import type { Row } from './history.ts'

/** Dollars a market must hold before its price counts as an answer. Below this, one small purchase moves it too far. */
export const MIN_HELD = 50
export const answers = (m: { valueUsd: number }) => m.valueUsd >= MIN_HELD
export const MONTH = 30 * 86_400

export type Mark = { at: number; label: string; title: string; url: string; time: number }
const kindOf = (n: News) => (n.type === 'news' ? 'News story' : /financial results|quarterly report|annual report/.test(n.title) ? 'Company results' : 'Company filing')
const RANK = ['Company results', 'Company filing', 'News story']
/** Where a moment lies on a chart that draws its points evenly spaced, from 0 to 1. */
export function place(times: number[], time: number): number {
  const i = times.findLastIndex((t) => t <= time)
  if (i < 0) return 0
  if (i >= times.length - 1) return 1
  return (i + (time - times[i]) / (times[i + 1] - times[i])) / (times.length - 1)
}
/** The events to mark: results first, then other filings, then news, newest first, and never closer together than `gap`. */
export function marks(items: News[], times: number[], gap: number): Mark[] {
  if (times.length < 2) return []
  const out: Mark[] = []
  const all = items.map((n) => ({ n, time: Date.parse(n.at) / 1000, label: kindOf(n) })).filter((x) => x.time > times[0] && x.time <= times[times.length - 1])
  for (const { n, time, label } of all.sort((a, b) => RANK.indexOf(a.label) - RANK.indexOf(b.label) || b.time - a.time)) {
    const at = place(times, time)
    if (out.every((m) => Math.abs(m.at - at) >= gap)) out.push({ at, label, title: n.title, url: n.url, time })
  }
  return out.sort((a, b) => a.at - b.at)
}
/** "▲ 3.9 points in 30 days", measured from that many days ago or from the opening of a younger market. */
export function move(now: number, before: number, whole: boolean, days = 30): { up: boolean | null; text: string } {
  const points = Math.round((now - before) * 1000) / 10
  const since = whole ? `in ${days} days` : 'since it opened'
  return points === 0 ? { up: null, text: `Unchanged ${since}` } : { up: points > 0, text: `${points > 0 ? '▲' : '▼'} ${Math.abs(points).toFixed(1)} ${Math.abs(points) === 1 ? 'point' : 'points'} ${since}` }
}

export const WEEK = 7 * 86_400
type Held = { id: number; valueUsd: number; createdAt: number; weights: bigint[]; parts: { index: number; share: number }[] }
export type Change = { part: number; by: number; whole: boolean }
/** The last seven days: markets with an answer, most money first, each with its part that moved most (null if none did). */
export function week<M extends Held>(markets: M[], rows: Row[], now: number) {
  const start = now - WEEK
  const list = markets.filter(answers).sort((a, b) => b.valueUsd - a.valueUsd).map((m) => {
    const moves = m.parts.map((p): Change => ({ part: p.index, by: p.share - (valueAt(shareHistory(rows, m.id, p.index, m.weights), start) ?? p.share), whole: m.createdAt <= start }))
    return { m, change: most(moves) }
  })
  const top = most(list.flatMap((x) => (x.change ? [{ ...x.change, m: x.m }] : [])))
  return { list, top, left: markets.length - list.length, from: Math.max(start, Math.min(now, ...list.map((x) => x.m.createdAt))) }
}
/** The largest change that still shows after rounding to a tenth of a point. */
function most<T extends { by: number }>(moves: T[]): T | null {
  const seen = moves.filter((c) => Math.round(c.by * 1000) !== 0)
  return seen.length ? seen.reduce((a, b) => (Math.abs(b.by) > Math.abs(a.by) ? b : a)) : null
}
/** "Launch’s", "Optimus robots’" */
export const whose = (name: string) => `${name}${/s$/i.test(name) ? '’' : '’s'}`
