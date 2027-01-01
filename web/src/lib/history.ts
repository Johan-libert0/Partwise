// The network is the database. This reads the Hub's public events once, remembers them in the browser,
// and afterwards asks only for new ones.
import { parseEventLogs } from 'viem'
import { contestAbi, hubAbi } from '../../../shared/abi.ts'
import { inPieces } from '../../../shared/logs.ts'
import { D, pub } from './config.ts'

type Base = { time: number; tx: string; order: number }
export type MarketRow = Base & { type: 'market'; id: number; asset: number; creator: string; parts: string[]; weights: bigint[]; partsPerToken: number; title: string; about: string }
export type SyncRow = Base & { type: 'sync'; id: number; reserves: bigint[] }
export type TradeRow = Base & { type: 'trade'; id: number; account: string; part: number; isBuy: boolean; backing: bigint; parts: bigint; fee: bigint; usdPrice: number }
export type SetsRow = Base & { type: 'sets'; id: number; account: string; made: boolean; backing: bigint; parts: bigint }
export type LiquidityRow = Base & { type: 'liquidity'; id: number; account: string; added: boolean; shares: bigint; backing: bigint; fees: bigint; partsOut: bigint[] }
export type QueuedRow = Base & { type: 'queued'; ticket: number; account: string; asset: number; amount: bigint; readyAt: number; reason: number }
export type CollectedRow = Base & { type: 'collected'; ticket: number; account: string }
export type RoundRow = Base & { type: 'round'; round: number; title: string; entryClosesAt: number; startsAt: number; endsAt: number }
export type EnteredRow = Base & { type: 'entered'; round: number; account: string }
export type Row = MarketRow | SyncRow | TradeRow | SetsRow | LiquidityRow | QueuedRow | CollectedRow | RoundRow | EnteredRow

const STEP = 5_000_000
const KEY = `history:v1:${D.chainId}:${D.hub}`
const enc = (_: string, v: unknown) => (typeof v === 'bigint' ? `#${v}` : v)
const dec = (_: string, v: unknown) => (typeof v === 'string' && /^#\d+$/.test(v) ? BigInt(v.slice(1)) : v)

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('platform', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}
async function kv<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  try {
    const db = await open()
    return await new Promise((ok, no) => {
      const r = f(db.transaction('kv', mode).objectStore('kv'))
      r.onsuccess = () => ok(r.result as T)
      r.onerror = () => no(r.error)
    })
  } catch {
    return undefined // private browsing: read from the network every time
  }
}

let rows: Row[] = []
let scannedTo = D.startBlock - 1
let started = false
let busy: Promise<Row[]> | null = null

export function loadHistory(): Promise<Row[]> {
  return (busy ??= read().finally(() => (busy = null)))
}
async function read(): Promise<Row[]> {
  if (!started) {
    const saved = await kv<string>('readonly', (s) => s.get(KEY))
    if (saved) {
      try {
        const x = JSON.parse(saved, dec) as { to: number; rows: Row[] }
        ;[rows, scannedTo] = [x.rows, x.to]
      } catch { /* start again from the network */ }
    }
    started = true
  }
  const head = Number(await pub.getBlockNumber({ cacheTime: 0 }))
  if (head < scannedTo) [rows, scannedTo] = [[], D.startBlock - 1] // the local test chain was restarted
  const fresh: Row[] = []
  for (let from = scannedTo + 1; from <= head; from += STEP) {
    const to = Math.min(head, from + STEP - 1)
    // One contract for each request: the network allows those a hundred times more blocks than a request for two.
    const [a, b] = await Promise.all([D.hub, D.contest].map((address) => inPieces(from, to, (x, y) => pub.getLogs({ address, fromBlock: BigInt(x), toBlock: BigInt(y) }))))
    fresh.push(...decode([...a, ...b]).sort((x, y) => x.order - y.order))
  }
  if (fresh.length) rows = [...rows, ...fresh]
  scannedTo = head
  if (fresh.length) void kv('readwrite', (s) => s.put(JSON.stringify({ to: head, rows }, enc), KEY))
  return rows
}

export function decode(logs: Parameters<typeof parseEventLogs>[0]['logs']): Row[] {
  const out: Row[] = []
  for (const l of parseEventLogs({ abi: [...hubAbi, ...contestAbi], logs })) {
    const b = (time: bigint): Base => ({ time: Number(time), tx: l.transactionHash!, order: Number(l.blockNumber) * 10_000 + l.logIndex! })
    const a = l.args as any
    switch (l.eventName) {
      case 'MarketCreated':
        out.push({ ...b(a.time), type: 'market', id: Number(a.id), asset: Number(a.asset), creator: a.creator, parts: [...a.parts], weights: [...a.weights], partsPerToken: Number(a.partsPerToken), title: a.title, about: a.about })
        break
      case 'Sync': out.push({ ...b(a.time), type: 'sync', id: Number(a.id), reserves: [...a.reserves] }); break
      case 'Trade':
        out.push({ ...b(a.time), type: 'trade', id: Number(a.id), account: a.account, part: Number(a.part), isBuy: a.isBuy, backing: a.backing, parts: a.parts, fee: a.fee, usdPrice: Number(a.usdPrice) / 1e8 })
        break
      case 'Sets': out.push({ ...b(a.time), type: 'sets', id: Number(a.id), account: a.account, made: a.made, backing: a.backing, parts: a.parts }); break
      case 'Liquidity':
        out.push({ ...b(a.time), type: 'liquidity', id: Number(a.id), account: a.account, added: a.added, shares: a.shares, backing: a.backing, fees: a.fees, partsOut: [...a.partsOut] })
        break
      case 'Queued': out.push({ ...b(a.time), type: 'queued', ticket: Number(a.ticket), account: a.account, asset: Number(a.asset), amount: a.amount, readyAt: Number(a.readyAt), reason: Number(a.reason) }); break
      case 'Collected': out.push({ ...b(a.time), type: 'collected', ticket: Number(a.ticket), account: a.account }); break
      case 'RoundCreated': out.push({ ...b(0n), type: 'round', round: Number(a.round), title: a.title, entryClosesAt: Number(a.entryClosesAt), startsAt: Number(a.startsAt), endsAt: Number(a.endsAt) }); break
      case 'Entered': out.push({ ...b(a.time), type: 'entered', round: Number(a.round), account: a.account }); break
    }
  }
  return out
}
