// Fills a LOCAL test chain with practice markets and a few days of trades, for looking at the site and for the browser tests.
// Never touches a public network. Start Anvil a few days in the past, deploy, then run this:
//   anvil --timestamp $(date -d '-5 days' +%s)  →  npm run deploy:local  →  node web/e2e/seed.ts
import { createPublicClient, createWalletClient, http, parseEther, type Abi, type Address, type Hex } from 'viem'
import { mnemonicToAccount } from 'viem/accounts'
import { readFileSync } from 'node:fs'
import { contestAbi, hubAbi, testDeskAbi, testTokenAbi } from '../../shared/abi.ts'
import { CHAINS } from '../../shared/chains.ts'
import type { Deployment } from '../../shared/assets.ts'

const D = JSON.parse(readFileSync(new URL('../../shared/deployments/local.json', import.meta.url), 'utf8')) as Deployment
const pub = createPublicClient({ chain: CHAINS.local, transport: http(), pollingInterval: 50 })
const phrase = 'test test test test test test test test test test test junk' // public Anvil phrase
const wallets = [0, 1, 2, 3, 4].map((addressIndex) => createWalletClient({ account: mnemonicToAccount(phrase, { addressIndex }), chain: CHAINS.local, transport: http() }))
const rpc = (method: string, params: unknown[] = []) => pub.request({ method, params } as never)
const who = (i: number) => wallets[i].account.address

async function send(i: number, address: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[], value?: bigint) {
  const { request, result } = await pub.simulateContract({ account: wallets[i].account, address, abi, functionName, args, value } as never)
  const r = await pub.waitForTransactionReceipt({ hash: (await wallets[i].writeContract(request as never)) as Hex })
  if (r.status !== 'success') throw new Error(functionName)
  return result as any
}
const hub = (i: number, f: string, args: unknown[], value?: bigint) => send(i, D.hub, hubAbi, f, args, value)
const far = 2n ** 40n
const asset = (key: string) => D.assets.find((a) => a.key === key)!
const later = async (seconds: number) => { await rpc('evm_increaseTime', [seconds]); await rpc('evm_mine') }

if (Number(await pub.readContract({ address: D.hub, abi: hubAbi, functionName: 'marketCount' })) > 0) throw new Error('This chain already has markets. Restart it first.')

const usdOf = async (key: string) => Number(await pub.readContract({ address: D.hub, abi: hubAbi, functionName: 'priceOf', args: [BigInt(asset(key).id)] })) / 1e8
const decimals = (key: string) => (key === 'BTC' ? 8 : 18)
const worth = async (key: string, usd: number) => BigInt(Math.round((usd / (await usdOf(key))) * 1e8)) * 10n ** BigInt(decimals(key) - 8)

for (const a of D.assets) if (a.key !== 'ETH') await send(0, a.token, testTokenAbi, 'setMinter', [who(0), true])
for (let i = 0; i < 4; i++) {
  await send(i, D.desk!, testDeskAbi, 'claim', [])
  for (const a of D.assets) {
    if (a.key === 'ETH') continue
    await send(0, a.token, testTokenAbi, 'mint', [who(i), await worth(a.key, 5_000)])
    await send(i, a.token, testTokenAbi, 'approve', [D.hub, 2n ** 255n])
  }
}
const markets: { key: string; title: string; about: string; weights: number[]; names: string[]; symbols: string[]; usd: number }[] = [
  { key: 'TSLA', title: 'Tesla by business', about: 'Splits one Tesla token into its main lines of business. Each part follows what traders think that business is worth.', weights: [50, 20, 15, 10, 5], names: ['Cars', 'Robotaxi', 'Energy', 'Optimus robots', 'Everything else'], symbols: ['CARS', 'TAXI', 'NRG', 'BOT', 'REST'], usd: 900 },
  { key: 'NVDA', title: 'NVIDIA: AI or everything else', about: 'Two parts. Is NVIDIA worth more as a data centre company, or for the rest of what it does?', weights: [80, 20], names: ['Data centre', 'Everything else'], symbols: ['DC', 'OTHER'], usd: 600 },
  { key: 'ETH', title: 'What drives Ethereum', about: 'Four reasons people hold ether.', weights: [40, 30, 20, 10], names: ['Store of value', 'Finance apps', 'Layer 2 networks', 'Staking'], symbols: ['STORE', 'DEFI', 'L2', 'STAKE'], usd: 500 },
  { key: 'SPCX', title: 'SpaceX by mission', about: '', weights: [45, 30, 15, 10], names: ['Starlink', 'Launch', 'Starship', 'Government work'], symbols: ['LINK', 'LNCH', 'SHIP', 'GOV'], usd: 400 },
  { key: 'BTC', title: 'Bitcoin: gold or money', about: '', weights: [70, 30], names: ['Digital gold', 'Everyday money'], symbols: ['GOLD', 'CASH'], usd: 300 },
]
for (const [id, m] of markets.entries()) {
  const amount = await worth(m.key, m.usd)
  await hub(id % 2, 'createMarket', [{ asset: BigInt(asset(m.key).id), partsPerToken: 100n, weights: m.weights.map((w) => BigInt(w) * 10n ** 16n), names: m.names, symbols: m.symbols, title: m.title, about: m.about, amount }], m.key === 'ETH' ? amount : undefined)
}
// A fixed sequence of trades, so every run looks the same.
let s = 7
const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const target = Date.now() / 1000
const start = Number((await pub.getBlock()).timestamp)
const steps = 90
for (let t = 0; t < steps; t++) {
  await later(Math.max(61, Math.floor((target - 400 - start) / steps)))
  const i = 1 + Math.floor(rand() * 3)
  const id = Math.floor(rand() * rand() * markets.length)
  const m = markets[id]
  const part = Math.floor(rand() * m.names.length)
  const { parts } = (await pub.readContract({ address: D.hub, abi: hubAbi, functionName: 'getMarket', args: [BigInt(id)] })) as { parts: readonly Address[] }
  const has = (await pub.readContract({ address: parts[part], abi: testTokenAbi, functionName: 'balanceOf', args: [who(i)] })) as bigint
  if (has > parseEther('0.05') && rand() < 0.4) await hub(i, 'sell', [BigInt(id), BigInt(part), has / 2n, 0n, who(i), far])
  else {
    const amount = await worth(m.key, 5 + rand() * 35)
    await hub(i, 'buy', [BigInt(id), BigInt(part), amount, 0n, who(i), far], m.key === 'ETH' ? amount : undefined)
  }
}
await hub(2, 'makeSets', [0n, await worth('TSLA', 60)])
await hub(3, 'addLiquidity', [0n, await worth('TSLA', 150), 0n, far])
const gap = Math.floor(Date.now() / 1000) - Number((await pub.getBlock()).timestamp)
if (gap > 1) await later(gap)
const now = Number((await pub.getBlock()).timestamp)
await send(0, D.contest, contestAbi, 'createRound', ['Practice week', BigInt(now + 86_400), BigInt(now + 86_400), BigInt(now + 7 * 86_400)])
// An earnings-week contest about Tesla: one round for each part, and two picks.
for (let part = 0; part < 5; part++) await send(0, D.contest, contestAbi, 'createRound', [`pick:0:${part}`, BigInt(now + 2 * 86_400), BigInt(now + 2 * 86_400), BigInt(now + 4 * 86_400)])
await send(1, D.contest, contestAbi, 'enter', [2n])
await send(2, D.contest, contestAbi, 'enter', [3n])
console.log(`Ready: ${markets.length} markets and ${steps} trades. Chain clock is ${Math.floor(Date.now() / 1000) - now}s behind.`)
