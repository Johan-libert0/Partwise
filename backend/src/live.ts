// Test network only. Opens the first markets with test tokens, then does every main action once as a real transaction.
// Each transaction is listed in docs/LIVE_TRANSACTIONS.md.   node backend/src/live.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, formatEther, http, type Abi, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { contestAbi, hubAbi, testDeskAbi, zapAbi } from '../../shared/abi.ts'
import type { Deployment } from '../../shared/assets.ts'
import { CHAINS } from '../../shared/chains.ts'
import { sleep } from './http.ts'

const root = new URL('../../', import.meta.url)
const D = JSON.parse(readFileSync(new URL('shared/deployments/testnet.json', root), 'utf8')) as Deployment
const chain = CHAINS.testnet
const transport = http(process.env.RPC_URL)
const account = privateKeyToAccount((process.env.DEPLOYER_KEY ?? readFileSync(new URL('.secrets/deployer.key', root), 'utf8').trim()) as Hex)
const pub = createPublicClient({ chain, transport, pollingInterval: 300 })
const wallet = createWalletClient({ account, chain, transport })
if ((await pub.getChainId()) !== chain.id) throw new Error('Wrong network.')
const me = account.address
const lines: string[] = []

async function send(what: string, address: Address, abi: Abi | readonly unknown[], functionName: string, args: unknown[], value?: bigint) {
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args, value } as never)
  const hash = await wallet.writeContract(request as never)
  const r = await pub.waitForTransactionReceipt({ hash })
  if (r.status !== 'success') throw new Error(`${what} failed: ${hash}`)
  lines.push(`| ${what} | [\`${hash.slice(0, 10)}…\`](${chain.blockExplorers.default.url}/tx/${hash}) | ${r.gasUsed} |`)
  console.log(`  ${what}  ${hash}`)
}
const hub = (what: string, f: string, args: unknown[], value?: bigint) => send(what, D.hub, hubAbi, f, args, value)
const read = (functionName: string, args: unknown[] = []) => pub.readContract({ address: D.hub, abi: hubAbi, functionName, args } as never) as Promise<any>
const token = (key: string) => D.assets.find((a) => a.key === key)!
const balance = (address: Address) => pub.readContract({ address, abi: erc20Abi, functionName: 'balanceOf', args: [me] })
const approve = (name: string, address: Address, to: Address) => send(`Allow ${name}`, address, erc20Abi, 'approve', [to, 2n ** 255n])
const soon = async () => (await pub.getBlock()).timestamp + 1200n
const start = await pub.getBalance({ address: me })

type Plan = { key: string; share: bigint; title: string; about: string; weights: number[]; names: string[]; symbols: string[] }
const plans: Plan[] = [
  { key: 'SPCX', share: 300n, title: 'SpaceX by mission', about: 'Splits one SpaceX token into its main lines of work.', weights: [45, 30, 15, 10], names: ['Starlink', 'Launch', 'Starship', 'Government work'], symbols: ['LINK', 'LNCH', 'SHIP', 'GOV'] },
  { key: 'NVDA', share: 250n, title: 'NVIDIA: data centre or the rest', about: 'Is NVIDIA worth more for its data centre business, or for everything else it does?', weights: [80, 20], names: ['Data centre', 'Everything else'], symbols: ['DC', 'REST'] },
  { key: 'GOOGL', share: 200n, title: 'Alphabet by business', about: 'Splits one Alphabet token into its main lines of business.', weights: [55, 15, 20, 10], names: ['Search', 'YouTube', 'Cloud', 'Other bets'], symbols: ['SRCH', 'TUBE', 'CLOUD', 'BETS'] },
  { key: 'BTC', share: 150n, title: 'Bitcoin: gold or money', about: 'Is bitcoin mainly a store of value, or money to spend?', weights: [70, 30], names: ['Digital gold', 'Everyday money'], symbols: ['GOLD', 'CASH'] },
]
if ((await read('marketCount')) === 0n) {
  await send('Claim test dollars', D.desk!, testDeskAbi, 'claim', [])
  await approve('test dollars (desk)', D.dollars!, D.desk!)
  for (const p of plans) {
    const a = token(p.key)
    await send(`Get test ${p.key}`, D.desk!, testDeskAbi, 'buy', [a.token, p.share * 1_000_000n, 1n])
    await approve(p.key, a.token, D.hub)
    await hub(`Open market: ${p.title}`, 'createMarket', [{ asset: BigInt(a.id), partsPerToken: 100n, weights: p.weights.map((w) => BigInt(w) * 10n ** 16n), names: p.names, symbols: p.symbols, title: p.title, about: p.about, amount: ((await balance(a.token)) * 8n) / 10n }])
  }
}
// One of everything, on the SpaceX market.
const spcx = token('SPCX').token
const tenth = (await balance(spcx)) / 10n
const parts = (await read('getMarket', [0n])).parts as Address[]
await hub('Buy a part', 'buy', [0n, 0n, tenth, 1n, me, await soon()])
await hub('Switch one part for another', 'switchPart', [0n, 0n, 2n, (await balance(parts[0])) / 4n, 1n, await soon()])
await hub('Split a token into a full set', 'makeSets', [0n, tenth * 2n])
await hub('Fund a market', 'addLiquidity', [0n, tenth, 1n, await soon()])
await approve('test dollars (dollar trading)', D.dollars!, D.zap)
const order = { dollars: D.dollars!, exchange: D.desk!, id: 0n, part: 1n, minBacking: 1n, minOut: 1n }
await send('Buy a part with dollars', D.zap, zapAbi, 'buy', [{ ...order, amount: 20_000_000n, data: encodeFunctionData({ abi: testDeskAbi, functionName: 'buy', args: [spcx, 20_000_000n, 0n] }), deadline: await soon() }])
await hub('Withdraw within 60 seconds: correctly queued for 48 hours', 'redeemSets', [0n, tenth / 10n])
const ticket = (await read('ticketCount')) - 1n
if (ticket < 0n || (await read('getTicket', [ticket])).account?.toLowerCase() !== me.toLowerCase()) throw new Error('The fast withdrawal was not queued.')
console.log('  waiting 65 seconds, then withdrawing normally')
process.env.RPC_URL ? await pub.request({ method: 'evm_increaseTime', params: [65] } as never).catch(() => sleep(65_000)) : await sleep(65_000)
const tickets = await read('ticketCount')
await hub('Sell a part', 'sell', [0n, 0n, (await balance(parts[0])) / 2n, 1n, me, await soon()])
await hub('Join a full set and withdraw', 'redeemSets', [0n, tenth])
await hub('Collect trading fees', 'claimFees', [0n])
await hub('Take back some funds from a market', 'removeLiquidity', [0n, (await read('getPosition', [0n, me]))[0] / 10n, 1n, await soon()])
await approve('a part (dollar trading)', parts[1], D.zap)
const some = (await balance(parts[1])) / 2n
await send('Sell a part for dollars', D.zap, zapAbi, 'sell', [{ ...order, amount: some, data: encodeFunctionData({ abi: testDeskAbi, functionName: 'sell', args: [spcx, 2n ** 256n - 1n, 0n] }), deadline: await soon() }])
if ((await read('ticketCount')) !== tickets) throw new Error('A normal withdrawal was held.')
const now = (await pub.getBlock()).timestamp
await send('Create a practice contest', D.contest, contestAbi, 'createRound', ['Practice round 1', now + 3n * 86_400n, now + 3n * 86_400n, now + 10n * 86_400n])
const round = (await pub.readContract({ address: D.contest, abi: contestAbi, functionName: 'roundCount' })) - 1n
await send('Enter the contest', D.contest, contestAbi, 'enter', [round])
const spent = start - (await pub.getBalance({ address: me }))
if (!process.env.RPC_URL) {
  const file = new URL('docs/LIVE_TRANSACTIONS.md', root)
  const old = existsSync(file) ? readFileSync(file, 'utf8') + '\n' : '# Real test-network transactions\n\nEvery main action, done once on Robinhood Chain Testnet with test money.\n'
  writeFileSync(file, `${old}\n## ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC\n\nHub: [\`${D.hub}\`](${chain.blockExplorers.default.url}/address/${D.hub})\n\n| Action | Transaction | Gas |\n|---|---|---|\n${lines.join('\n')}\n`)
}
console.log(`Done: ${lines.length} transactions, ${formatEther(spent)} test ETH in fees. Withdrawal ticket ${ticket} can be collected after 48 hours.`)
