import { expect, test } from 'vitest'
import { pickedBy, pickResult, picksOf, pickTitle } from '../src/lib/picks.ts'
import { allBacked, covered, marketOk, marketProof } from '../src/lib/proof.ts'
import type { MarketRow, Row } from '../src/lib/history.ts'

const E = 10n ** 18n
let o = 0
const base = (time: number) => ({ time, tx: '0x', order: o++ })
const market: MarketRow = { ...base(1), type: 'market', id: 4, asset: 2, creator: '0xC', parts: ['0x1', '0x2'], weights: [E / 2n, E / 2n], partsPerToken: 100, title: 'T', about: '' }
const round = (n: number, title: string, at = 100): Row => ({ ...base(5), type: 'round', round: n, title, entryClosesAt: at, startsAt: at, endsAt: at + 100 })
const enter = (time: number, n: number, account: string): Row => ({ ...base(time), type: 'entered', round: n, account })
const sync = (time: number, a: bigint, b: bigint): Row => ({ ...base(time), type: 'sync', id: 4, reserves: [a, b] })
const both = [market, sync(1, 10n * E, 10n * E), round(0, 'Practice week'), round(1, pickTitle(4, 0)), round(2, pickTitle(4, 1))]

test('a contest appears when every part of the market has its round', () => {
  expect(picksOf(both.slice(0, 4))).toEqual([])
  expect(picksOf(both)).toEqual([{ market: 4, closes: 100, ends: 200, rounds: [1, 2] }])
  expect(picksOf([...both, round(3, pickTitle(4, 0))])[0].rounds).toEqual([1, 2]) // made twice by mistake: the first stays
  expect(picksOf([market, round(1, pickTitle(9, 0)), round(2, pickTitle(9, 1))])).toEqual([]) // no such market
})
test('only the first pick of a wallet counts', () => {
  const [p] = picksOf(both)
  expect([...pickedBy([...both, enter(10, 0, '0xAa'), enter(11, 2, '0xAa'), enter(12, 1, '0xaA'), enter(13, 1, '0xBb')], p)]).toEqual([['0xaa', 1], ['0xbb', 0]])
})
test('the gain runs from when picks close to the end', () => {
  const [p] = picksOf(both)
  // Before the close: part 1 leads. Between close and end part 0 gains. After the end nothing counts.
  const rows = [...both, sync(50, 20n * E, 10n * E), sync(150, 10n * E, 10n * E), sync(250, 30n * E, 10n * E)]
  const r = pickResult(rows, p, 999)
  expect(r.best).toEqual([0])
  expect(r.gains[0]).toBeGreaterThan(0)
  expect(r.gains[1]).toBeLessThan(0)
  expect(pickResult(both, p, 999)).toEqual({ gains: [0, 0], best: [] }) // nothing moved, nobody wins
})
test('proof: tokens held and parts that exist', () => {
  const m = { id: 0, asset: 2, partsPerToken: 100, decimals: 8 }
  const ok = marketProof(m, 2n * 10n ** 8n, [150n * E, 20n * E], [50n * E, 180n * E])
  expect([ok.covers, ok.exist, marketOk(ok)]).toEqual([200n * E, 200n * E, true])
  expect(marketOk(marketProof(m, 2n * 10n ** 8n, [150n * E, 20n * E], [51n * E, 180n * E]))).toBe(false)
  const token = (held: bigint, owed: bigint) => [{ id: 2, held, owed }]
  expect(allBacked(token(2n * 10n ** 8n, 2n * 10n ** 8n), [ok])).toBe(true)
  expect(allBacked(token(2n * 10n ** 8n - 1n, 2n * 10n ** 8n), [ok])).toBe(false)
  expect(allBacked(token(10n ** 8n, 10n ** 8n), [ok])).toBe(false) // owes less than what its market needs
  expect(covered(999_999n, 1_000_000n)).toBe(0.9999)
  expect(covered(5n, 0n)).toBe(1)
})
