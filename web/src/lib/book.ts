// Turns the event history into holdings, profit and loss, rankings and contest scores.
// Money is counted in the backing token first and converted to dollars at the end.
import { partShares } from '../../../shared/math.ts'
import type { LiquidityRow, MarketRow, Row, TradeRow } from './history.ts'

export type Lot = { parts: number; cost: number; realised: number }
export type Pool = { shares: bigint; cost: number; earned: number }
export type Book = {
  /** account → market → one lot per part, amounts in tokens */
  lots: Map<string, Map<number, Lot[]>>
  pools: Map<string, Map<number, Pool>>
  volume: Map<string, number>
}
type Info = { market: MarketRow; decimals: number; prices: number[]; reserves: bigint[] }
const E18 = 1e18

const lower = (a: string) => a.toLowerCase()
function get<K, V>(m: Map<K, V>, k: K, make: () => V): V {
  let v = m.get(k)
  if (v === undefined) m.set(k, (v = make()))
  return v
}

/** Removes `n` parts from a lot at average cost and returns that cost. Parts that were sent in from elsewhere cost nothing here. */
function take(lot: Lot, n: number): { cost: number; known: number } {
  const known = Math.min(n, lot.parts)
  const cost = lot.parts > 0 ? (lot.cost * known) / lot.parts : 0
  lot.parts -= known
  lot.cost -= cost
  if (lot.parts < 1e-12) [lot.parts, lot.cost] = [0, 0]
  return { cost, known }
}

/** `after` sees the book after each record that changes a market. */
export function buildBook(rows: Row[], decimalsOf: (asset: number) => number, after?: (r: Row, m: Info, book: Book) => void): Book {
  const markets = new Map<number, Info>()
  const book: Book = { lots: new Map(), pools: new Map(), volume: new Map() }
  const lots = (a: string, m: Info): Lot[] =>
    get(get(book.lots, lower(a), () => new Map()), m.market.id, () => m.market.parts.map(() => ({ parts: 0, cost: 0, realised: 0 })))

  for (const r of rows) {
    if (r.type === 'market') {
      const reserves = r.weights.map(() => 10n ** 18n)
      markets.set(r.id, { market: r, decimals: decimalsOf(r.asset), reserves, prices: partShares(reserves, r.weights) })
      continue
    }
    if (!('id' in r)) continue
    const m = markets.get(r.id)
    if (!m) continue
    if (r.type === 'sync') {
      m.reserves = r.reserves
      m.prices = partShares(r.reserves, m.market.weights)
      after?.(r, m, book)
      continue
    }
    const unit = 10 ** m.decimals
    const mine = lots(r.account, m)
    if (r.type === 'trade') {
      const n = Number(r.parts) / E18
      const b = Number(r.backing) / unit
      const lot = mine[r.part]
      get(book.volume, lower(r.account), () => 0)
      book.volume.set(lower(r.account), book.volume.get(lower(r.account))! + b * r.usdPrice)
      if (r.isBuy) {
        lot.parts += n
        lot.cost += b
      } else {
        const { cost, known } = take(lot, n)
        if (n > 0) lot.realised += (b * known) / n - cost
      }
    } else if (r.type === 'sets') {
      const n = Number(r.parts) / E18
      const b = Number(r.backing) / unit
      mine.forEach((lot, i) => {
        if (r.made) {
          lot.parts += n
          lot.cost += b * m.prices[i]
        } else {
          const { cost, known } = take(lot, n)
          if (n > 0) lot.realised += (b * m.prices[i] * known) / n - cost
        }
      })
    } else pool(book, r, m, mine, unit)
    after?.(r, m, book)
  }
  return book
}

/**
 * One wallet's profit after each record that changed it, in dollars. As on the Portfolio page, profit is counted in tokens and
 * turned into dollars at today's token price, so the last point is today's figure.
 */
export function profitHistory(rows: Row[], account: string, decimalsOf: (asset: number) => number, usdOf: (asset: number) => number): PricePoint[] {
  const me = lower(account)
  const out: PricePoint[] = []
  const profit = new Map<number, number>()
  const fees = new Map<number, number>() // earned but not collected yet
  buildBook(rows, decimalsOf, (r, m, book) => {
    const { id, asset, partsPerToken, weights } = m.market
    const lots = book.lots.get(me)?.get(id)
    const mine = book.pools.get(me)?.get(id)
    if (!lots && !mine) return
    let total = 0n
    for (const p of book.pools.values()) total += p.get(id)?.shares ?? 0n
    if (r.type === 'trade' && mine && total > 0n) fees.set(id, (fees.get(id) ?? 0) + ((Number(r.fee) / 10 ** m.decimals) * Number(mine.shares)) / Number(total))
    if (r.type === 'liquidity' && lower(r.account) === me && r.fees > 0n) fees.set(id, 0)
    const parts = (lots ?? []).reduce((s, l, i) => s + l.realised + (l.parts * m.prices[i]) / partsPerToken - l.cost, 0)
    const pool = mine ? mine.earned + (fees.get(id) ?? 0) + poolValue(mine.shares, total, m.reserves, weights, partsPerToken) - mine.cost : 0
    profit.set(id, (parts + pool) * usdOf(asset))
    const value = [...profit.values()].reduce((s, v) => s + v, 0)
    if (out.length && out[out.length - 1].time === r.time) out[out.length - 1].value = value
    else out.push({ time: r.time, value })
  })
  return out
}

function pool(book: Book, r: LiquidityRow, m: Info, mine: Lot[], unit: number) {
  const p = get(get(book.pools, lower(r.account), () => new Map()), r.id, () => ({ shares: 0n, cost: 0, earned: 0 }))
  let extra = 0
  r.partsOut.forEach((x, i) => {
    const n = Number(x) / E18
    const value = (n * m.prices[i]) / m.market.partsPerToken
    mine[i].parts += n
    mine[i].cost += value
    extra += value
  })
  const b = Number(r.backing) / unit
  p.earned += Number(r.fees) / unit
  if (r.added) {
    p.shares += r.shares
    p.cost += b - extra
  } else if (r.shares > 0n) {
    const part = p.shares > 0n ? Number(r.shares) / Number(p.shares) : 1
    p.earned += b + extra - p.cost * part
    p.cost -= p.cost * part
    p.shares -= r.shares
  }
}

/** What a pool share is worth now, in backing tokens. */
export function poolValue(shares: bigint, total: bigint, reserves: readonly bigint[], weights: readonly bigint[], partsPerToken: number): number {
  if (total === 0n) return 0
  const p = partShares(reserves, weights)
  const all = reserves.reduce((s, r, i) => s + ((Number(r) / E18) * p[i]) / partsPerToken, 0)
  return (all * Number(shares)) / Number(total)
}

export type Rank = { account: string; profit: number; volume: number; trades: number }

/**
 * Contest rules: only buys and sells made during the contest count. Parts still held at the end count at the closing price.
 * Selling parts that were not bought during the contest earns nothing.
 */
export function contestRanks(
  rows: Row[], entrants: string[], startsAt: number, endsAt: number, decimalsOf: (asset: number) => number, usdOf: (asset: number) => number,
): Rank[] {
  const markets = new Map<number, MarketRow>()
  const close = new Map<number, bigint[]>()
  const lastUsd = new Map<number, number>()
  const trades: TradeRow[] = []
  const inside = new Set(entrants.map(lower))
  for (const r of rows) {
    if (r.type === 'market') markets.set(r.id, r)
    else if (r.type === 'sync' && r.time <= endsAt) close.set(r.id, r.reserves)
    else if (r.type === 'trade' && r.time <= endsAt) {
      const m = markets.get(r.id)
      if (m && r.usdPrice > 0) lastUsd.set(m.asset, r.usdPrice)
      if (r.time >= startsAt && inside.has(lower(r.account))) trades.push(r)
    }
  }
  const score = new Map<string, Rank>()
  for (const a of inside) score.set(a, { account: a, profit: 0, volume: 0, trades: 0 })
  const held = new Map<string, { id: number; part: number; account: string; n: number }>()
  const usd = (asset: number) => lastUsd.get(asset) ?? usdOf(asset)
  for (const t of trades) {
    const m = markets.get(t.id)!
    const value = (Number(t.backing) / 10 ** decimalsOf(m.asset)) * usd(m.asset)
    const s = score.get(lower(t.account))!
    const h = get(held, `${lower(t.account)}:${t.id}:${t.part}`, () => ({ id: t.id, part: t.part, account: lower(t.account), n: 0 }))
    const n = Number(t.parts) / E18
    s.trades++
    s.volume += value
    if (t.isBuy) {
      h.n += n
      s.profit -= value
    } else {
      const counted = Math.min(n, h.n)
      h.n -= counted
      if (n > 0) s.profit += (value * counted) / n
    }
  }
  for (const h of held.values()) {
    const m = markets.get(h.id)!
    const r = close.get(h.id)
    if (r && h.n > 0) score.get(h.account)!.profit += ((h.n * partShares(r, m.weights)[h.part]) / m.partsPerToken) * usd(m.asset)
  }
  return [...score.values()].sort((a, b) => b.profit - a.profit || b.volume - a.volume)
}

export type PricePoint = { time: number; value: number }
/** Share of a full set over time for one part: one point per change. */
export function shareHistory(rows: Row[], id: number, part: number, weights: readonly bigint[]): PricePoint[] {
  const out: PricePoint[] = []
  for (const r of rows) {
    if (r.type !== 'sync' || r.id !== id) continue
    const value = partShares(r.reserves, weights)[part]
    if (out.length && out[out.length - 1].time === r.time) out[out.length - 1].value = value
    else out.push({ time: r.time, value })
  }
  return out
}
/** Value at a past moment: the last change before it, or the first known value. */
export function valueAt(points: PricePoint[], time: number): number | null {
  let v: number | null = points[0]?.value ?? null
  for (const p of points) {
    if (p.time > time) break
    v = p.value
  }
  return v
}
