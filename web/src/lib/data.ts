// Everything the pages need, read live from the network or from the shared data files.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { erc20Abi, type Address } from 'viem'
import { contestAbi, hubAbi, partTokenAbi, testDeskAbi } from '../../../shared/abi.ts'
import type { AssetKey } from '../../../shared/assets.ts'
import { partShares } from '../../../shared/math.ts'
import type { Report } from '../../../shared/segments.ts'
import { buildBook, shareHistory, valueAt, type Book } from './book.ts'
import { assetById, assets, BASE, D, DATA_URL, networkTime, pub, sawBlock, type Asset } from './config.ts'
import { useLatest } from './feeds.ts'
import { toNum } from './format.ts'
import { loadHistory, type MarketRow, type Row } from './history.ts'
import { marketProof } from './proof.ts'

const hub = { address: D.hub, abi: hubAbi } as const
const POLL = 6_000

// ------------------------------------------------------------ shared files

/** Prices, news and facts are the same for both versions. The risk checks differ, so test money has its own. */
const OWN = ['risk']
const file = <T,>(name: string, every = 120_000) =>
  useQuery({
    queryKey: ['file', name],
    staleTime: every,
    refetchInterval: every,
    retry: 1,
    queryFn: async (): Promise<T> => {
      const r = await fetch(`${DATA_URL}${OWN.includes(name) ? BASE : ''}/${name}.json`, { cache: 'no-cache' })
      if (!r.ok || !r.headers.get('content-type')?.match(/json|text\/plain/)) throw new Error('Not available')
      return r.json()
    },
  })
export type LivePrice = { price: number; source: string; at: string; high?: number; low?: number; volume?: number; halted?: boolean; change24h?: number; liquidity?: number }
export type News = { id: string; assets: AssetKey[]; title: string; publisher: string; url: string; at: string; type: 'news' | 'filing' }
/** The shared price file, with every price replaced by Chainlink's as soon as it is newer. */
export function usePrices() {
  const q = file<{ at: string; assets: Partial<Record<AssetKey, LivePrice>> }>('prices')
  const { data: latest } = useLatest()
  const data = useMemo(() => {
    if (!q.data || !latest) return q.data
    const all = { ...q.data.assets }
    for (const [k, v] of Object.entries(latest) as [AssetKey, { price: number; time: number }][]) {
      if (!all[k] || v.time * 1000 > Date.parse(all[k].at)) all[k] = { ...all[k], price: v.price, at: new Date(v.time * 1000).toISOString(), source: 'Chainlink' }
    }
    return { ...q.data, assets: all }
  }, [q.data, latest])
  return { ...q, data }
}
export const useNews = () => file<{ at: string; items: News[] }>('news', 300_000)
export const useMood = () => file<{ at: string; data: { value: number; label: string } }>('mood', 900_000)
export const useLaunches = () => file<{ at: string; data: { name: string; at: string; status: string; place: string }[] }>('launches', 900_000)
export const useFigures = () => file<{ at: string; assets: Partial<Record<AssetKey, { label: string; value: number; period: string; ends: string }[]>>; reports?: Partial<Record<AssetKey, Report>> }>('figures', 900_000)
export const useAssetHistory = () => file<{ at: string; assets: Partial<Record<AssetKey, [number, number][]>> }>('history', 900_000)
export const useRisk = () =>
  file<{ at: string; assets: { key: AssetKey; codeUnchanged: boolean | null; published: boolean | null; heldUntil: number }[]; walletsChecked: number; notes: string[] }>('risk', 300_000)

// ------------------------------------------------------------ the network

export const useHistory = () => useQuery({ queryKey: ['chain', 'history'], queryFn: loadHistory, refetchInterval: POLL, structuralSharing: false })

export type AssetState = { id: number; usd: number; held: bigint; enabled: boolean; holdUntil: number }
export type Settings = {
  feeBps: number; walletCap: number; totalCap: number; totalUsd: number; minTrade: number; paused: boolean; owner: Address; guardian: Address
  /** Network time in seconds when this was read. */
  time: number; assets: AssetState[]
}
export const useSettings = () =>
  useQuery({
    queryKey: ['chain', 'settings'],
    refetchInterval: POLL,
    queryFn: async (): Promise<Settings> => {
      sawBlock((await pub.getBlock({ blockTag: 'latest' })).timestamp)
      const [feeBps, walletCap, totalCap, minTrade, paused, owner, guardian, totalUsd, ...rest] = await Promise.all([
        pub.readContract({ ...hub, functionName: 'feeBps' }),
        pub.readContract({ ...hub, functionName: 'walletCapUsd' }),
        pub.readContract({ ...hub, functionName: 'totalCapUsd' }),
        pub.readContract({ ...hub, functionName: 'minTradeUsd' }),
        pub.readContract({ ...hub, functionName: 'depositsPaused' }),
        pub.readContract({ ...hub, functionName: 'owner' }),
        pub.readContract({ ...hub, functionName: 'guardian' }),
        pub.readContract({ ...hub, functionName: 'totalUsd' }).catch(() => 0n),
        ...assets.map(async (a): Promise<AssetState> => {
          const [s, p] = await Promise.all([
            pub.readContract({ ...hub, functionName: 'getAsset', args: [BigInt(a.id)] }),
            pub.readContract({ ...hub, functionName: 'priceOf', args: [BigInt(a.id)] }).catch(() => 0n),
          ])
          return { id: a.id, usd: Number(p) / 1e8, held: s.held, enabled: s.enabled, holdUntil: Number(s.holdUntil) }
        }),
      ])
      return {
        feeBps, walletCap: Number(walletCap) / 1e8, totalCap: Number(totalCap) / 1e8, minTrade: Number(minTrade) / 1e8, paused, owner, guardian,
        totalUsd: Number(totalUsd) / 1e8, time: networkTime(), assets: rest as AssetState[],
      }
    },
  })

/** Current network time in seconds, ticking every second. */
export function useNow(): number {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return networkTime()
}

export type Part = { index: number; address: Address; name: string; symbol: string; share: number; change24h: number | null; usd: number; perToken: number }
export type Market = {
  id: number; asset: Asset; assetUsd: number; title: string; about: string; creator: string; createdAt: number; partsPerToken: number
  weights: bigint[]; reserves: readonly bigint[]; poolShares: bigint; sets: bigint; valueUsd: number; volume24h: number; trades: number; parts: Part[]
}
const labels = new Map<string, { name: string; symbol: string }>()

export function useMarkets() {
  const history = useHistory()
  const settings = useSettings()
  const created = useMemo(() => (history.data ?? []).filter((r): r is MarketRow => r.type === 'market'), [history.data])
  const live = useQuery({
    queryKey: ['chain', 'markets', created.length],
    placeholderData: (old) => old, // when someone opens a market, the others stay on screen while it loads
    enabled: history.isSuccess,
    refetchInterval: POLL,
    queryFn: () =>
      Promise.all(created.map(async (m) => {
        const [now, names] = await Promise.all([
          pub.readContract({ ...hub, functionName: 'getMarket', args: [BigInt(m.id)] }),
          Promise.all(m.parts.map(async (p) => {
            const address = p as Address
            if (!labels.has(p)) {
              const [name, symbol] = await Promise.all([
                pub.readContract({ address, abi: partTokenAbi, functionName: 'name' }),
                pub.readContract({ address, abi: partTokenAbi, functionName: 'symbol' }),
              ])
              labels.set(p, { name, symbol })
            }
            return { address, ...labels.get(p)! }
          })),
        ])
        return { now, names }
      })),
  })
  const markets = useMemo(() => {
    if (!live.data || !settings.data) return undefined
    const day = settings.data.time - 86_400
    return created.slice(0, live.data.length).map((m, i): Market => {
      const { now, names } = live.data[i]
      const asset = assetById(m.asset)!
      const usd = settings.data.assets.find((a) => a.id === m.asset)?.usd ?? 0
      const shares = partShares(now.reserves, m.weights)
      const trades = history.data!.filter((r) => r.type === 'trade' && r.id === m.id)
      return {
        id: m.id, asset, assetUsd: usd, title: m.title, about: m.about, creator: m.creator, createdAt: m.time, partsPerToken: m.partsPerToken,
        weights: m.weights, reserves: now.reserves, poolShares: now.poolShares, sets: now.sets, valueUsd: toNum(now.sets, asset.decimals) * usd,
        trades: trades.length,
        volume24h: trades.reduce((s, r) => (r.type === 'trade' && r.time >= day ? s + toNum(r.backing, asset.decimals) * (r.usdPrice || usd) : s), 0),
        parts: names.map((p, k) => {
          const before = valueAt(shareHistory(history.data!, m.id, k, m.weights), day)
          return { index: k, ...p, share: shares[k], change24h: before ? shares[k] / before - 1 : null, perToken: shares[k] / m.partsPerToken, usd: (shares[k] / m.partsPerToken) * usd }
        }),
      }
    })
  }, [live.data, settings.data, created, history.data])
  return { markets, settings: settings.data, history: history.data, error: history.error ?? live.error ?? settings.error, loading: !markets }
}
/** What the contract holds and owes. Every figure is read at the same block, so they belong together. */
export function useProof() {
  const history = useHistory()
  const created = useMemo(() => (history.data ?? []).filter((r): r is MarketRow => r.type === 'market'), [history.data])
  const q = useQuery({
    queryKey: ['chain', 'proof', created.length],
    enabled: history.isSuccess,
    placeholderData: (old) => old,
    refetchInterval: POLL,
    queryFn: async () => {
      const b = await pub.getBlock({ blockTag: 'latest' })
      const blockNumber = b.number
      const [tokens, markets] = await Promise.all([
        Promise.all(assets.map(async (a) => {
          const [held, s] = await Promise.all([
            pub.readContract({ address: a.token, abi: erc20Abi, functionName: 'balanceOf', args: [D.hub], blockNumber }),
            pub.readContract({ ...hub, functionName: 'getAsset', args: [BigInt(a.id)], blockNumber }),
          ])
          return { id: a.id, held, owed: s.held }
        })),
        Promise.all(created.map(async (m) => {
          const [now, supplies] = await Promise.all([
            pub.readContract({ ...hub, functionName: 'getMarket', args: [BigInt(m.id)], blockNumber }),
            Promise.all(m.parts.map((p) => pub.readContract({ address: p as Address, abi: erc20Abi, functionName: 'totalSupply', blockNumber }))),
          ])
          return { title: m.title, ...marketProof({ ...m, decimals: assetById(m.asset)!.decimals }, now.sets, supplies, now.reserves) }
        })),
      ])
      return { block: Number(b.number), at: Number(b.timestamp), tokens, markets }
    },
  })
  return { data: q.data, error: history.error ?? q.error }
}
export function useBook(): Book | undefined {
  const { data } = useHistory()
  return useMemo(() => (data ? buildBook(data, (id) => assetById(id)?.decimals ?? 18) : undefined), [data])
}

export type Mine = {
  eth: bigint
  tokens: Map<number, bigint>
  dollars: bigint
  parts: Map<string, bigint>
  pools: Map<number, { shares: bigint; fees: bigint }>
  lastDeposit: Map<number, number>
  holdUntil: number
  walletUsd: number
  nextClaimAt: number
}
/** Balances of the connected wallet. */
export function useMine(address: Address | null, markets: Market[] | undefined) {
  return useQuery({
    queryKey: ['chain', 'mine', address, markets?.length],
    enabled: !!address && !!markets,
    refetchInterval: POLL,
    placeholderData: (old, q) => (q?.queryKey[2] === address ? old : undefined),
    queryFn: async (): Promise<Mine> => {
      const a = address!
      const bal = (t: Address) => pub.readContract({ address: t, abi: erc20Abi, functionName: 'balanceOf', args: [a] })
      const m: Mine = { eth: 0n, tokens: new Map(), dollars: 0n, parts: new Map(), pools: new Map(), lastDeposit: new Map(), holdUntil: 0, walletUsd: 0, nextClaimAt: 0 }
      await Promise.all([
        pub.getBalance({ address: a }).then((x) => (m.eth = x)),
        ...assets.map((t) => bal(t.token).then((x) => m.tokens.set(t.id, x))),
        ...assets.map((t) => pub.readContract({ ...hub, functionName: 'lastDepositAt', args: [a, BigInt(t.id)] }).then((x) => m.lastDeposit.set(t.id, Number(x)))),
        ...markets!.flatMap((k) => k.parts.map((p) => bal(p.address).then((x) => m.parts.set(p.address, x)))),
        ...markets!.map((k) => pub.readContract({ ...hub, functionName: 'getPosition', args: [BigInt(k.id), a] }).then(([shares, fees]) => m.pools.set(k.id, { shares, fees }))),
        pub.readContract({ ...hub, functionName: 'walletHoldUntil', args: [a] }).then((x) => (m.holdUntil = Number(x))),
        pub.readContract({ ...hub, functionName: 'walletUsd', args: [a] }).then((x) => (m.walletUsd = Number(x) / 1e8)).catch(() => {}),
        ...(D.dollars ? [bal(D.dollars).then((x) => (m.dollars = x))] : []),
        ...(D.desk
          ? [
              pub.readContract({ address: D.desk, abi: testDeskAbi, functionName: 'nextClaimAt', args: [a] }).then((x) => (m.nextClaimAt = Number(x))),
            ]
          : []),
      ])
      return m
    },
  })
}

/** Dividend and split multiplier of each stock token. 1 = one token stands for one share. */
export const useMultipliers = () =>
  useQuery({
    queryKey: ['chain', 'multipliers'],
    staleTime: 60_000,
    queryFn: async () => {
      const abi = [
        { type: 'function', name: 'uiMultiplier', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
        { type: 'function', name: 'newUIMultiplier', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
        { type: 'function', name: 'effectiveAt', inputs: [], outputs: [{ type: 'uint256' }], stateMutability: 'view' },
      ] as const
      const out = new Map<number, { now: number; next: number; at: number }>()
      await Promise.all(assets.filter((a) => a.kind === 'stock').map(async (a) => {
        const read = (functionName: 'uiMultiplier' | 'newUIMultiplier' | 'effectiveAt') => pub.readContract({ address: a.token, abi, functionName })
        try {
          const now = Number(await read('uiMultiplier')) / 1e18
          const [next, at] = await Promise.all([read('newUIMultiplier'), read('effectiveAt')]).catch(() => [0n, 0n])
          out.set(a.id, { now, next: Number(next) / 1e18, at: Number(at) })
        } catch { /* Robinhood's own test tokens do not have this function */ }
      }))
      return out
    },
  })

export type Ticket = { id: number; account: string; asset: Asset; amount: bigint; readyAt: number; reason: number; paid: boolean; time: number }
export function tickets(rows: Row[] | undefined, account?: string | null): Ticket[] {
  const paid = new Set((rows ?? []).filter((r) => r.type === 'collected').map((r) => (r as { ticket: number }).ticket))
  return (rows ?? []).flatMap((r) =>
    r.type === 'queued' && (!account || r.account.toLowerCase() === account.toLowerCase())
      ? [{ id: r.ticket, account: r.account, asset: assetById(r.asset)!, amount: r.amount, readyAt: r.readyAt, reason: r.reason, paid: paid.has(r.ticket), time: r.time }]
      : [])
}
export const REASONS: Record<number, { title: string; text: string }> = {
  1: { title: 'Wallet flagged', text: 'An outside risk check flagged this wallet, so its withdrawals wait for 48 hours.' },
  2: { title: 'Token on hold', text: 'A risk check raised a concern about this token, so all withdrawals of it wait for up to 48 hours.' },
  3: { title: 'Unknown contract', text: 'The withdrawal came from a smart contract that has not been reviewed, not from an ordinary wallet.' },
  4: { title: 'Very fast withdrawal', text: 'It was requested less than 60 seconds after a deposit of the same token. Attacks often look like this.' },
  5: { title: 'Unusually large outflow', text: 'More than half of this token was leaving within one hour, so all withdrawals of it wait for up to 48 hours.' },
  6: { title: 'Token code changed', text: 'The issuer changed this token’s code, so withdrawals wait for up to 48 hours while people can look at it.' },
}
export { contestAbi }
