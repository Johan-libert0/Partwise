import { expect, test } from 'vitest'
import { inPieces } from '../../shared/logs.ts'

const upTo = (most: number) => async (from: number, to: number) => {
  if (to - from + 1 > most) throw Object.assign(new Error('RPC Request failed.'), { details: `query spans ${to - from + 1} blocks (${from} to ${to}), but only ${most} are allowed for this request; narrow the block range` })
  return Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((x) => x % 777 === 0)
}
test('a search that is too long is split, and nothing is lost, repeated or out of order', async () => {
  const all = await upTo(1e9)(1, 50_000)
  expect(await inPieces(1, 50_000, upTo(3_000))).toEqual(all)
})
test('other failures are passed on', async () => {
  let n = 0
  await expect(inPieces(1, 50_000, async () => { n++; throw new Error('fetch failed') })).rejects.toThrow('fetch failed')
  expect(n).toBe(1)
})
