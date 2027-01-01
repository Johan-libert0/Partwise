import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { backingFor, buyOut, costOfTrade, partShares, sellOut } from '../../shared/math.ts'

const flat = (JSON.parse(readFileSync(new URL('../../contracts/test/vectors.json', import.meta.url), 'utf8')).flat as string[]).map(Number)
const rows: { k: number; a: number; buy: number; sell: number; r: number[]; w: number[] }[] = []
for (let i = 0; i < flat.length;) {
  const n = flat[i]
  rows.push({ k: flat[i + 1], a: flat[i + 2] / 1e18, buy: flat[i + 3] / 1e18, sell: flat[i + 4] / 1e18, r: flat.slice(i + 5, i + 5 + n).map((x) => x / 1e18), w: flat.slice(i + 5 + n, i + 5 + 2 * n).map((x) => x / 1e18) })
  i += 5 + 2 * n
}
const near = (got: number, want: number, size: number) => expect(Math.abs(got - want)).toBeLessThanOrEqual(Math.max(want, size) * 1e-9)

test('the site’s pricing agrees with the 80 exact answers used to test the contract', () => {
  expect(rows.length).toBe(80)
  for (const { k, a, buy, sell, r, w } of rows) {
    near(buyOut(r, w, k, a), buy, a)
    near(sellOut(r, w, k, a), sell, a)
  }
})
test('part shares always add up to one', () => {
  for (const { r, w } of rows) expect(partShares(r.map((x) => BigInt(Math.round(x * 1e6)) * 10n ** 12n), w.map((x) => BigInt(Math.round(x * 1e18)))).reduce((a, b) => a + b)).toBeCloseTo(1, 12)
})
test('the cost for a wanted amount buys that amount', () => {
  const R = [100n, 80n, 130n].map((x) => x * 10n ** 18n)
  const W = [5n, 3n, 2n].map((x) => x * 10n ** 17n)
  for (const want of [0.001, 1, 30, 150]) {
    const cost = backingFor(R, W, 1, want, 100, 50)!
    expect(buyOut([100, 80, 130], [0.5, 0.3, 0.2], 1, cost * 0.995 * 100)).toBeCloseTo(want, 8)
  }
  expect(backingFor(R, W, 1, 0, 100, 50)).toBeNull()
})
test('cost of a trade is the share lost, never negative', () => {
  expect(costOfTrade(100, 98)).toBeCloseTo(0.02)
  expect(costOfTrade(100, 101)).toBe(0)
  expect(costOfTrade(0, 0)).toBe(0)
})
