// "What is it worth?": the answer, and the events marked on its chart.
import type { News } from './data.ts'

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
/** "▲ 3.9 points in 30 days", measured from 30 days ago or from the opening of a younger market. */
export function move(now: number, before: number, whole: boolean): { up: boolean | null; text: string } {
  const points = Math.round((now - before) * 1000) / 10
  const since = whole ? 'in 30 days' : 'since it opened'
  return points === 0 ? { up: null, text: `Unchanged ${since}` } : { up: points > 0, text: `${points > 0 ? '▲' : '▼'} ${Math.abs(points).toFixed(1)} ${Math.abs(points) === 1 ? 'point' : 'points'} ${since}` }
}
