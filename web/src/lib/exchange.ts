// Dollars in and out. The test network swaps at the test desk; the main network swaps real USDG through KyberSwap.
// KyberSwap's answer is never trusted on its own: the Zap contract checks what really arrives against the limits set here.
import { encodeFunctionData, getAddress, type Address, type Hex } from 'viem'
import { testDeskAbi } from '../../../shared/abi.ts'
import { KYBER } from '../../../shared/assets.ts'
import { D, pub, type Asset } from './config.ts'

export const DOLLARS = D.exchange ? 'USDG' : 'tUSD'
export const DOLLARS_NAME = D.exchange ? 'USDG' : 'Test dollars'
/** The contract that does the swap. */
export const EXCHANGE = D.exchange ?? D.desk
export const viaDollars = (a: Asset) => !!D.dollars && !!EXCHANGE && (!!D.exchange || a.origin === 'ours')

type Route = { routeSummary: { amountIn: string; amountOut: string }; routerAddress: string }
const BUSY = 'The dollar exchange is busy or not answering. We will try again. You can still trade with the token itself.'
// No x-client-id header: it makes the browser send an extra permission request for every price, which counts against the limit, and it did not raise the limit.
/** A price this young, in milliseconds, is used for the order too. KyberSwap limits how often it may be asked. */
const FRESH = 20_000
let last: { ask: string; at: number; route: Route } | null = null

async function kyber<T>(path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(KYBER + path, { signal: AbortSignal.timeout(12_000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  } catch {
    throw new Error(BUSY)
  }
  const x = (await r.json().catch(() => null)) as { code: number; data: T } | null
  // 4008: no route. 4011: the token is unknown there.
  if (x && (x.code === 4008 || x.code === 4011)) throw new Error('The dollar exchange has no price for this amount.')
  if (!r.ok || !x || x.code !== 0) throw new Error(BUSY)
  return x.data
}
async function route(from: Address, to: Address, amount: bigint, reuse = false): Promise<Route> {
  const ask = `${from}:${to}:${amount}`
  if (reuse && last?.ask === ask && Date.now() - last.at < FRESH) return last.route
  const x = await kyber<Route>(`/routes?tokenIn=${from}&tokenOut=${to}&amountIn=${amount}`)
  // Money only ever goes through the one exchange contract that the owner approved.
  if (getAddress(x.routerAddress) !== getAddress(D.exchange!) || BigInt(x.routeSummary.amountIn) !== amount) throw new Error(BUSY)
  last = { ask, at: Date.now(), route: x }
  return x
}
const desk = (a: Asset, buying: boolean, amount: bigint) => pub.readContract({ address: D.desk!, abi: testDeskAbi, functionName: buying ? 'quoteBuy' : 'quoteSell', args: [a.token, amount] })

/** What a swap gives now: tokens for dollars when buying, dollars for tokens when selling. */
export async function swapQuote(a: Asset, buying: boolean, amount: bigint): Promise<bigint> {
  if (!D.exchange) return desk(a, buying, amount)
  if (amount === 0n) return 0n
  const [from, to] = buying ? [D.dollars!, a.token] : [a.token, D.dollars!]
  return BigInt((await route(from, to, amount)).routeSummary.amountOut)
}

/** The instruction for the exchange, made just before signing so that it is fresh. The swapped money goes to the Zap contract. */
export async function swapData(a: Asset, buying: boolean, amount: bigint, slipPercent: number, deadline: bigint): Promise<Hex> {
  if (!D.exchange)
    return buying
      ? encodeFunctionData({ abi: testDeskAbi, functionName: 'buy', args: [a.token, amount, 0n] })
      : encodeFunctionData({ abi: testDeskAbi, functionName: 'sell', args: [a.token, 2n ** 256n - 1n, 0n] })
  const [from, to] = buying ? [D.dollars!, a.token] : [a.token, D.dollars!]
  const { routeSummary } = await route(from, to, amount, true)
  const x = await kyber<{ data: Hex; routerAddress: string }>('/route/build', { routeSummary, sender: D.zap, recipient: D.zap, slippageTolerance: Math.round(slipPercent * 100), deadline: Number(deadline) })
  if (getAddress(x.routerAddress) !== getAddress(D.exchange)) throw new Error(BUSY)
  return x.data
}
