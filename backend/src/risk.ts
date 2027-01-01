// Outside risk checks. They run on a schedule, so they add to the Hub's own instant rules and never replace them.
// The keeper key can start a 48-hour hold and update test prices. It cannot move anyone's money.
import { createPublicClient, createWalletClient, http, parseEventLogs, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { hubAbi, testFeedsAbi } from '../../shared/abi.ts'
import { ASSETS, type AssetKey, type Deployment } from '../../shared/assets.ts'
import { CHAINS } from '../../shared/chains.ts'
import { inPieces } from '../../shared/logs.ts'
import { getJson, sleep } from './http.ts'
import type { Price } from './prices.ts'

export type State = { hub?: string; scannedTo?: number; wallets?: Record<string, number>; published?: Partial<Record<AssetKey, boolean>>; historyAt?: Partial<Record<AssetKey, number>>; figuresAt?: number }
export type RiskReport = {
  at: string
  assets: { key: AssetKey; codeUnchanged: boolean | null; published: boolean | null; heldUntil: number }[]
  walletsChecked: number
  walletsHeld: string[]
  notes: string[]
}

// Findings serious enough to hold a wallet. Weak signals are left out so ordinary users are not affected.
const SERIOUS = ['cybercrime', 'money_laundering', 'financial_crime', 'stealing_attack', 'phishing_activities', 'blackmail_activities', 'sanctioned', 'malicious_mining_activities', 'darkweb_transactions'] as const
export const isSerious = (r: Record<string, string> | undefined) => !!r && SERIOUS.some((k) => r[k] === '1')

export function clients(d: Deployment) {
  const chain = CHAINS[d.network]
  const transport = http(process.env.RPC_URL)
  const pub = createPublicClient({ chain, transport })
  const key = process.env.KEEPER_KEY as Hex | undefined
  const account = key ? privateKeyToAccount(key) : undefined
  return { pub, account, wallet: account ? createWalletClient({ account, chain, transport }) : undefined }
}

/** Is the token's source code published? The test network's explorer says so; for the main network, Sourcify does. */
async function isPublished(d: Deployment, token: string): Promise<boolean> {
  if (d.network === 'testnet') return Boolean((await getJson(`${CHAINS.testnet.blockExplorers.default.url}/api/v2/addresses/${token}`)).is_verified)
  const r = await fetch(`https://sourcify.dev/server/v2/contract/${d.chainId}/${token}`, { signal: AbortSignal.timeout(15_000) })
  if (r.status === 404) return false // Sourcify's way of saying "not published"
  if (!r.ok) throw new Error(`sourcify.dev answered ${r.status}`)
  return Boolean((await r.json()).match)
}

export async function checkRisk(d: Deployment, state: State, log: (s: string) => void): Promise<RiskReport> {
  const { pub, wallet, account } = clients(d)
  const notes: string[] = []
  if (state.hub !== d.hub) Object.assign(state, { hub: d.hub, scannedTo: undefined, wallets: {}, published: {} }) // a new deployment starts afresh
  const hub = { address: d.hub, abi: hubAbi } as const
  if (!wallet) notes.push('No keeper key set: problems are reported but no hold is started.')

  const act = async (what: string, functionName: 'holdWallet' | 'holdAsset' | 'checkCode', args: readonly [any]) => {
    if (!wallet || !account) return false
    try {
      const { request } = await pub.simulateContract({ ...hub, account, functionName, args } as never)
      const hash = await wallet.writeContract(request as never)
      const receipt = await pub.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('transaction failed')
      notes.push(what)
      return true
    } catch (e) {
      log(`${what}: ${(e as any).shortMessage ?? (e as Error).message}`)
      return false
    }
  }

  // 1. Token code: unchanged, and still published on the explorer.
  const assets: RiskReport['assets'] = []
  for (const x of d.assets) {
    let codeUnchanged: boolean | null = null
    let published: boolean | null = null
    let a = await pub.readContract({ ...hub, functionName: 'getAsset', args: [BigInt(x.id)] })
    try {
      const now = await pub.readContract({ ...hub, functionName: 'codeIdOf', args: [a.token, a.beacon] })
      codeUnchanged = now === a.codeId
      if (!codeUnchanged && now !== a.seenCodeId) await act(`${x.key}: token code changed`, 'checkCode', [BigInt(x.id)])
    } catch (e) {
      log(`Code check ${x.key}: ${(e as any).shortMessage ?? (e as Error).message}`)
    }
    if (d.network !== 'local') {
      try {
        published = await isPublished(d, a.token)
        // Only a token that was published before and no longer is counts as suspicious.
        const was = state.published?.[x.key]
        if (was && !published) await act(`${x.key}: published code withdrawn`, 'holdAsset', [BigInt(x.id)])
        ;(state.published ??= {})[x.key] = published || !!was
      } catch (e) {
        log(`Published-code check ${x.key}: ${(e as Error).message}`)
      }
    }
    a = await pub.readContract({ ...hub, functionName: 'getAsset', args: [BigInt(x.id)] })
    assets.push({ key: x.key, codeUnchanged, published, heldUntil: Number(a.holdUntil) })
  }

  // 2. Wallets that used the platform: checked against GoPlus once every 7 days, a few per run.
  const wallets = (state.wallets ??= {})
  const head = Number(await pub.getBlockNumber())
  let from = state.scannedTo ? state.scannedTo + 1 : d.startBlock
  while (from <= head) {
    const to = Math.min(head, from + 4_999_999)
    const logs = await inPieces(from, to, (a, b) => pub.getLogs({ address: d.hub, fromBlock: BigInt(a), toBlock: BigInt(b) }))
    for (const l of parseEventLogs({ abi: hubAbi, logs, eventName: ['Trade', 'Sets', 'Liquidity'] })) wallets[l.args.account.toLowerCase()] ??= 0
    from = to + 1
  }
  state.scannedTo = head

  const held: string[] = []
  let checked = 0
  const due = Object.entries(wallets).filter(([, at]) => Date.now() - at > 7 * 86_400_000).slice(0, 8)
  for (const [address] of due) {
    if (d.network === 'local') break
    try {
      const r = await getJson(`https://api.gopluslabs.io/api/v1/address_security/${address}`)
      if (r.code !== 1) throw new Error(r.message)
      wallets[address] = Date.now()
      checked++
      if (isSerious(r.result) && (await act(`Wallet ${address}: flagged by GoPlus`, 'holdWallet', [address]))) held.push(address)
    } catch (e) {
      log(`GoPlus: ${(e as Error).message}`)
      break
    }
    await sleep(1_500)
  }
  return { at: new Date().toISOString(), assets, walletsChecked: checked, walletsHeld: held, notes }
}

/** Test network only: copies real prices on-chain when they move by more than 1%. */
export async function updateTestPrices(d: Deployment, prices: Partial<Record<AssetKey, Price>>, log: (s: string) => void) {
  const { pub, wallet, account } = clients(d)
  if (!d.feeds || !wallet || !account) return 0
  const idx: bigint[] = []
  const val: bigint[] = []
  for (const x of d.assets) {
    const p = prices[x.key]?.price
    if (!p) continue
    const now = await pub.readContract({ address: d.hub, abi: hubAbi, functionName: 'priceOf', args: [BigInt(x.id)] })
    if (Math.abs(p / (Number(now) / 1e8) - 1) > 0.01) {
      idx.push(BigInt(ASSETS.findIndex((a) => a.key === x.key)))
      val.push(BigInt(Math.round(p * 1e8)))
    }
  }
  if (!idx.length) return 0
  try {
    const { request } = await pub.simulateContract({ account, address: d.feeds, abi: testFeedsAbi, functionName: 'set', args: [idx, val] })
    await pub.waitForTransactionReceipt({ hash: await wallet.writeContract(request) })
    return idx.length
  } catch (e) {
    log(`Test prices: ${(e as any).shortMessage ?? (e as Error).message}`)
    return 0
  }
}
