import { expect, test } from 'vitest'
import { buildBook, contestRanks, poolValue, profitHistory, shareHistory, valueAt } from '../src/lib/book.ts'
import type { MarketRow, Row } from '../src/lib/history.ts'

const E = 10n ** 18n
const h = E / 2n
let o = 0
const base = (time: number) => ({ time, tx: '0x', order: o++ })
const [A, B, C] = ['0xAa', '0xbB', '0xCc']
const market: MarketRow = { ...base(1), type: 'market', id: 0, asset: 2, creator: C, parts: ['0x1', '0x2'], weights: [h, h], partsPerToken: 100, title: 'T', about: '' }
const sync = (time: number, a: bigint, b: bigint): Row => ({ ...base(time), type: 'sync', id: 0, reserves: [a, b] })
const trade = (time: number, account: string, part: number, isBuy: boolean, backing: bigint, parts: bigint, usdPrice = 100): Row => ({ ...base(time), type: 'trade', id: 0, account, part, isBuy, backing, parts, fee: 0n, usdPrice })
const dec = () => 18
const even = sync(1, 100n * E, 100n * E)

test('profit uses average cost and splits taken from open', () => {
  const rows = [market, even, trade(2, A, 0, true, E, 100n * E), trade(3, A, 0, true, 2n * E, 100n * E), trade(4, A, 0, false, 2n * E, 50n * E)]
  const lot = buildBook(rows, dec).lots.get('0xaa')!.get(0)![0]
  expect(lot.parts).toBeCloseTo(150)
  expect(lot.cost).toBeCloseTo(2.25)
  expect(lot.realised).toBeCloseTo(1.25)
})
test('parts sent from another wallet earn no profit when sold', () => {
  const lot = buildBook([market, even, trade(2, A, 0, true, E, 10n * E), trade(3, A, 0, false, 4n * E, 40n * E)], dec).lots.get('0xaa')!.get(0)![0]
  expect(lot.realised).toBeCloseTo(0) // a quarter of the sale matches the known 10 parts, which cost exactly that
  expect(lot.parts).toBe(0)
})
test('a full set made and joined again breaks even', () => {
  const sets = (made: boolean): Row => ({ ...base(2), type: 'sets', id: 0, account: A, made, backing: E, parts: 100n * E })
  const lots = buildBook([market, sync(1, 100n * E, 50n * E), sets(true), sets(false)], dec).lots.get('0xaa')!.get(0)!
  expect(lots.reduce((s, l) => s + l.realised + l.cost, 0)).toBeCloseTo(0)
})
test('funding a market counts fees and matches cost to the share removed', () => {
  const liq = (added: boolean, shares: bigint, backing: bigint, fees = 0n): Row => ({ ...base(2), type: 'liquidity', id: 0, account: B, added, shares, backing, fees, partsOut: [0n, 0n] })
  const p = buildBook([market, even, liq(true, 100n, 4n * E), liq(false, 50n, 2n * E, E / 10n)], dec).pools.get('0xbb')!.get(0)!
  expect(p.shares).toBe(50n)
  expect(p.cost).toBeCloseTo(2)
  expect(p.earned).toBeCloseTo(0.1)
  expect(poolValue(1n, 2n, [100n * E, 100n * E], [h, h], 100)).toBeCloseTo(0.5)
  expect(poolValue(1n, 0n, [E, E], [h, h], 100)).toBe(0)
})
test('contest counts only trades by entrants inside the window', () => {
  const rows = [market, even,
    trade(5, A, 0, true, E, 100n * E), // before the start
    trade(11, A, 0, true, E, 100n * E), trade(12, A, 0, false, 3n * E, 150n * E), // 50 of these came from before, so a third is ignored
    trade(13, B, 1, true, E, 100n * E), sync(13, 150n * E, 50n * E),
    trade(14, C, 1, true, E, 100n * E), // did not enter
    trade(25, B, 1, false, 9n * E, 100n * E)] // after the end
  const ranks = contestRanks(rows, [A, B], 10, 20, dec, () => 999)
  expect(ranks.map((r) => r.account)).toEqual(['0xaa', '0xbb'])
  expect(ranks[0].profit).toBeCloseTo(100) // sold for 200 of the 300, paid 100
  expect(ranks[1].profit).toBeCloseTo(75 - 100) // still holds 100 parts at a 75% share
  expect(ranks[1].trades).toBe(1)
})
test('share history keeps one point for each moment', () => {
  const pts = shareHistory([market, even, sync(5, 100n * E, 300n * E), sync(5, 100n * E, 100n * E), sync(9, 300n * E, 100n * E)], 0, 0, [h, h])
  expect(pts.map((p) => p.time)).toEqual([1, 5, 9])
  expect(valueAt(pts, 7)).toBeCloseTo(0.5)
  expect(valueAt(pts, 9)).toBeCloseTo(0.25)
  expect(valueAt([], 9)).toBeNull()
})
test('profit over time follows price moves, fees and sales, and other wallets do not add points', () => {
  const liq = (added: boolean, shares: bigint, backing: bigint, fees = 0n): Row => ({ ...base(2), type: 'liquidity', id: 0, account: B, added, shares, backing, fees, partsOut: [0n, 0n] })
  const rows = [market, even, liq(true, 100n, 2n * E), { ...trade(5, A, 0, true, E, 200n * E), fee: E / 100n } as Row, sync(5, 100n * E, 100n * E), sync(9, 100n * E, 300n * E), trade(12, A, 0, false, 2n * E, 200n * E), sync(12, 100n * E, 100n * E)]
  const a = profitHistory(rows, A, dec, () => 100)
  expect(a.map((p) => p.time)).toEqual([5, 9, 12])
  expect(a[0].value).toBeCloseTo(0)
  expect(a[1].value).toBeCloseTo(50) // 200 parts at a 75% share are worth 1.5 tokens, bought for 1
  expect(a[2].value).toBeCloseTo(100)
  const b = profitHistory(rows, B, dec, () => 100)
  expect(b[1].value - b[0].value).toBeCloseTo(1) // the whole fee, still uncollected
  expect(profitHistory(rows, C, dec, () => 100)).toEqual([])
})
