// Real prices of tokens and stocks, read by the browser from Chainlink on Robinhood Chain. Every past price stays there as a numbered round.
import { useQuery } from '@tanstack/react-query'
import { parseAbi } from 'viem'
import type { AssetKey } from '../../../shared/assets.ts'
import { assets, real, type Asset } from './config.ts'
import type { PricePoint } from './book.ts'

const abi = parseAbi([
  'function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)',
  'function getRoundData(uint80) view returns (uint80, int256, uint256, uint256, uint80)',
])
const OLDEST = 5 * 86_400 // a feed silent for longer is not shown as a live price
export type Latest = { round: bigint; price: number; time: number }

/** The newest price of every token with a feed. One small request every 15 seconds. */
export const useLatest = () =>
  useQuery({
    queryKey: ['feed', 'latest'],
    refetchInterval: 15_000,
    staleTime: 10_000,
    queryFn: async () => {
      const withFeed = assets.filter((a) => a.feed)
      const rows = await real.multicall({ contracts: withFeed.map((a) => ({ address: a.feed!, abi, functionName: 'latestRoundData' }) as const) })
      const out: Partial<Record<AssetKey, Latest>> = {}
      rows.forEach((r, i) => {
        if (r.status !== 'success') return
        const [round, answer, , time] = r.result
        if (answer > 0n && Date.now() / 1000 - Number(time) < OLDEST) out[withFeed[i].key] = { round, price: Number(answer) / 1e8, time: Number(time) }
      })
      if (!Object.keys(out).length) throw new Error('No prices')
      return out
    },
  })

const known = new Map<AssetKey, { newest: bigint; oldest: bigint; points: PricePoint[] }>()
const PHASE = (1n << 64n) - 1n

async function read(asset: Asset, from: bigint, to: bigint): Promise<PricePoint[]> {
  if (to < from) return []
  const ids = Array.from({ length: Number(to - from) + 1 }, (_, i) => from + BigInt(i))
  const rows = await real.multicall({ batchSize: 8_192, contracts: ids.map((id) => ({ address: asset.feed!, abi, functionName: 'getRoundData', args: [id] }) as const) })
  if (rows.every((r) => r.status !== 'success')) throw new Error('No past prices')
  return rows.flatMap((r) => (r.status === 'success' && r.result[1] > 0n ? [{ time: Number(r.result[3]), value: Number(r.result[1]) / 1e8 }] : []))
}
/** Every price Chainlink published since a moment, oldest first. Only rounds not seen before are requested. */
export async function rounds(asset: Asset, latest: bigint, since: number): Promise<PricePoint[]> {
  const first = (latest & ~PHASE) + 1n // numbering starts again when Chainlink replaces the contract behind a feed
  let k = known.get(asset.key)
  if (!k || k.oldest < first || latest - k.newest > 500n) k = { newest: latest, oldest: latest + 1n, points: [] }
  else if (latest > k.newest) k = { ...k, newest: latest, points: [...k.points, ...(await read(asset, k.newest + 1n, latest))] }
  for (let i = 0; i < 12 && k.oldest > first && (k.points[0]?.time ?? Infinity) > since; i++) {
    const from: bigint = k.oldest - 160n > first ? k.oldest - 160n : first
    k = { ...k, oldest: from, points: [...(await read(asset, from, k.oldest - 1n)), ...k.points] }
  }
  known.set(asset.key, k)
  return k.points
}
export function useRounds(asset: Asset, days: number, on: boolean) {
  const { data, isError } = useLatest()
  const latest = data?.[asset.key]
  const q = useQuery({
    queryKey: ['feed', 'rounds', asset.key, days, String(latest?.round)],
    enabled: on && !!latest,
    staleTime: Infinity,
    placeholderData: (old, before) => (before?.queryKey[2] === asset.key && before.queryKey[3] === days ? old : undefined),
    queryFn: () => rounds(asset, latest!.round, Date.now() / 1000 - days * 86_400),
  })
  return { points: q.data, failed: isError || q.isError || (!!data && !latest) }
}
