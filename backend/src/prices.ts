// Real reference prices. First choice: Chainlink on Robinhood Chain. Second: Robinhood's public price service.
import { createPublicClient, http, parseAbi } from 'viem'
import { ASSETS, type AssetKey } from '../../shared/assets.ts'
import { mainnet } from '../../shared/chains.ts'
import { getJson } from './http.ts'

export type Price = {
  price: number
  source: 'Chainlink' | 'Robinhood'
  at: string
  high?: number
  low?: number
  volume?: number
  halted?: boolean
  change24h?: number
  liquidity?: number
}
const feedAbi = parseAbi(['function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)'])
const DAY = 86_400_000

export async function readPrices(log: (s: string) => void = console.warn): Promise<Partial<Record<AssetKey, Price>>> {
  const out: Partial<Record<AssetKey, Price>> = {}
  const client = createPublicClient({ chain: mainnet, transport: http(undefined, { timeout: 15_000 }) })
  const withFeed = ASSETS.filter((a) => a.feed)
  const [feeds, quotes] = await Promise.allSettled([
    client.multicall({ contracts: withFeed.map((a) => ({ address: a.feed!, abi: feedAbi, functionName: 'latestRoundData' }) as const) }),
    getJson('https://api.robinhood.com/rhj/prices'),
  ])
  if (feeds.status === 'fulfilled') {
    feeds.value.forEach((r, i) => {
      if (r.status !== 'success') return
      const at = Number(r.result[3]) * 1000
      const price = Number(r.result[1]) / 1e8
      if (price > 0 && Date.now() - at < 5 * DAY) out[withFeed[i].key] = { price, source: 'Chainlink', at: new Date(at).toISOString() }
    })
  } else log(`Chainlink: ${feeds.reason?.shortMessage ?? feeds.reason}`)

  if (quotes.status === 'fulfilled') {
    for (const q of quotes.value.quotes ?? []) {
      const a = ASSETS.find((x) => x.kind === 'stock' && x.key === q.tokenSymbol)
      if (!a) continue
      const mid = (Number(q.tokenBid) + Number(q.tokenAsk)) / 2
      if (!out[a.key] && mid > 0) out[a.key] = { price: mid, source: 'Robinhood', at: q.generatedAt }
      const p = out[a.key]
      // High and low are quoted per share, so scale them to one token.
      const scale = Number(q.bid) > 0 ? Number(q.tokenBid) / Number(q.bid) : 0
      if (p && scale > 0) {
        Object.assign(p, {
          high: Number(q.dailyHigh) * scale || undefined,
          low: Number(q.dailyLow) * scale || undefined,
          volume: Number(q.dailyTradingVolume) || undefined,
          halted: Boolean(q.isTradingHalt),
        })
      }
    }
  } else log(`Robinhood prices: ${quotes.reason?.message}`)
  return out
}
