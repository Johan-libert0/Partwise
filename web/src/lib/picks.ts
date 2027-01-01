// Earnings-week contests: everyone picks the part they think will gain most. The contest contract only knows rounds and entrants,
// so each part is a round of its own and entering it is the pick. The round's title says which market and part it stands for.
import { shareHistory, valueAt } from './book.ts'
import type { MarketRow, Row } from './history.ts'

export type Pick = { market: number; closes: number; ends: number; /** The round of each part. */ rounds: number[] }
const TITLE = /^pick:(\d{1,9}):(\d{1,2})$/
export const pickTitle = (market: number, part: number) => `pick:${market}:${part}`
export const isPick = (title: string) => TITLE.test(title)

/** All contests, and for each market and time the parts that have a round so far. */
export function pickRounds(rows: Row[]): { market: number; closes: number; ends: number; rounds: Map<number, number> }[] {
  const all = new Map<string, { market: number; closes: number; ends: number; rounds: Map<number, number> }>()
  for (const r of rows) {
    const t = r.type === 'round' && TITLE.exec(r.title)
    if (!t || r.type !== 'round') continue
    const key = `${t[1]}:${r.startsAt}:${r.endsAt}`
    if (!all.has(key)) all.set(key, { market: Number(t[1]), closes: r.entryClosesAt, ends: r.endsAt, rounds: new Map() })
    const rounds = all.get(key)!.rounds
    if (!rounds.has(Number(t[2]))) rounds.set(Number(t[2]), r.round)
  }
  return [...all.values()]
}
/** Contests that have a round for every part of their market, newest first. */
export function picksOf(rows: Row[]): Pick[] {
  return pickRounds(rows).flatMap((p) => {
    const m = rows.find((r): r is MarketRow => r.type === 'market' && r.id === p.market)
    return m && m.parts.every((_, i) => p.rounds.has(i)) ? [{ ...p, rounds: m.parts.map((_, i) => p.rounds.get(i)!) }] : []
  }).sort((a, b) => b.closes - a.closes)
}
/** Each wallet's pick. Only the first counts, so nobody can enter twice. */
export function pickedBy(rows: Row[], p: Pick): Map<string, number> {
  const out = new Map<string, number>()
  for (const r of rows) {
    const part = r.type === 'entered' ? p.rounds.indexOf(r.round) : -1
    if (r.type === 'entered' && part >= 0 && !out.has(r.account.toLowerCase())) out.set(r.account.toLowerCase(), part)
  }
  return out
}
/** How much each part's share has changed since picks closed, and the parts that gained most. Nobody wins if no part gained. */
export function pickResult(rows: Row[], p: Pick, now: number): { gains: number[]; best: number[] } {
  const m = rows.find((r): r is MarketRow => r.type === 'market' && r.id === p.market)!
  const gains = m.parts.map((_, i) => {
    const points = shareHistory(rows, m.id, i, m.weights)
    const [a, b] = [valueAt(points, p.closes), valueAt(points, Math.min(now, p.ends))]
    return a && b ? b / a - 1 : 0
  })
  const top = Math.max(...gains)
  return { gains, best: top > 1e-9 ? gains.flatMap((g, i) => (top - g < 1e-9 ? [i] : [])) : [] }
}
