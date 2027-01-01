// Version 2.0: deploys to the REAL Robinhood Chain and gives control to the owner's wallet in the same run.
//   node backend/src/deploy-real.ts 0xOwner          checks everything and shows the cost. Sends nothing.
//   node backend/src/deploy-real.ts 0xOwner --send   the same, then deploys. Spends real ETH on network fees.
// If a run is interrupted, run it again: it continues from where it stopped (shared/deployments/mainnet-progress.json).
// With RPC_URL set to a private copy of the network it writes practice.json instead of mainnet.json.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, encodeDeployData, erc20Abi, formatEther, getAddress, http, parseAbi, parseEther, zeroAddress, type Abi, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { hubAbi } from '../../shared/abi.ts'
import { ASSETS, REAL, type Deployment } from '../../shared/assets.ts'
import { mainnet as chain } from '../../shared/chains.ts'
import { getJson } from './http.ts'

const WALLET_CAP = 10n * 10n ** 8n // $10 for one wallet
const TOTAL_CAP = 200n * 10n ** 8n // $200 for everyone
const KEEPER_MONEY = parseEther('0.0001') // enough for dozens of safety holds
const GAS_PER_CALL = 350_000n // more than any setup step needs
const MAX_FEE = parseEther(process.env.MAX_FEE_ETH ?? '0.003') // the script stops before spending more than this
const BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50'

const [to, flag] = process.argv.slice(2)
if (!to || (flag && flag !== '--send')) throw new Error('Usage: deploy-real.ts 0xOwner [--send]')
const owner = getAddress(to)
const root = new URL('../../', import.meta.url)
const pub = createPublicClient({ chain, transport: http(process.env.RPC_URL), pollingInterval: 500 })
const practice = /anvil/i.test(String(await pub.request({ method: 'web3_clientVersion' as never })))
const key = (process.env.DEPLOYER_KEY ?? readFileSync(new URL('.secrets/deployer.key', root), 'utf8').trim()) as Hex
const account = privateKeyToAccount(key)
const me = account.address
const wallet = createWalletClient({ account, chain, transport: http(process.env.RPC_URL) })
const keeperFile = new URL('.secrets/keeper.key', root)
const keeper = getAddress(process.env.KEEPER_ADDRESS ?? privateKeyToAccount(readFileSync(keeperFile, 'utf8').trim() as Hex).address)
const name = practice ? 'practice' : 'mainnet'
const outFile = new URL(`shared/deployments/${name}.json`, root)
const progressFile = new URL(`shared/deployments/${name}-progress.json`, root)

const problems: string[] = []
const check = (ok: boolean, what: string) => { console.log(`  ${ok ? 'ok ' : 'NO '} ${what}`); if (!ok) problems.push(what) }
const artifact = (n: string) => JSON.parse(readFileSync(new URL(`shared/artifacts/${n}.json`, root), 'utf8')) as { abi: Abi; bytecode: Hex }

// ---- 1. Check everything first

console.log(practice ? 'PRACTICE: a private copy of the real network.' : 'REAL NETWORK: Robinhood Chain.')
console.log(`Owner after deployment: ${owner}\nDeployed by: ${me}\nSafety key: ${keeper}\n\nChecks`)
check((await pub.getChainId()) === chain.id, `network is ${chain.id}`)
check(owner !== me && owner !== zeroAddress && owner !== keeper, 'the owner is a separate wallet')
const ownerCode = await pub.getCode({ address: owner })
check(!ownerCode || ownerCode.startsWith('0xef0100'), 'the owner is an ordinary wallet, not a contract')
check(!existsSync(outFile) || practice, 'not deployed before')
check((await pub.readContract({ address: REAL.dollars, abi: erc20Abi, functionName: 'symbol' })) === 'USDG' && (await pub.readContract({ address: REAL.dollars, abi: erc20Abi, functionName: 'decimals' })) === 6, 'dollars are USDG')
check(!!(await pub.getCode({ address: REAL.exchange })), 'the exchange exists')

const feedAbi = parseAbi(['function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)', 'function decimals() view returns (uint8)', 'function description() view returns (string)'])
const quotes = ((await getJson('https://api.robinhood.com/rhj/prices').catch(() => null))?.quotes ?? []) as { tokenSymbol: string; tokenBid: string; tokenAsk: string }[]
const plan: { key: Deployment['assets'][number]['key']; token: Hex; feed: Hex; beacon: Hex }[] = []
const time = Number((await pub.getBlock()).timestamp)
for (const a of ASSETS) {
  if (!a.feed) {
    console.log(`  --  ${a.key} is left out: it has no on-chain dollar price, so the deposit limits could not count it. It can be added later.`)
    continue
  }
  const token = getAddress(a.mainToken)
  const read = <T>(functionName: 'symbol' | 'decimals') => pub.readContract({ address: token, abi: erc20Abi, functionName }) as Promise<T>
  const [symbol, decimals, slot, code, round, feedDecimals, about] = await Promise.all([
    read<string>('symbol'), read<number>('decimals'), pub.getStorageAt({ address: token, slot: BEACON_SLOT }), pub.getCode({ address: token }),
    pub.readContract({ address: a.feed, abi: feedAbi, functionName: 'latestRoundData' }), pub.readContract({ address: a.feed, abi: feedAbi, functionName: 'decimals' }), pub.readContract({ address: a.feed, abi: feedAbi, functionName: 'description' }),
  ])
  const beacon = getAddress(`0x${(slot ?? '0x').slice(2).padStart(64, '0').slice(24)}`)
  const price = Number(round[1]) / 1e8
  const quote = quotes.find((q) => q.tokenSymbol === a.key)
  const mid = quote ? (Number(quote.tokenBid) + Number(quote.tokenAsk)) / 2 : 0
  const wanted = { ETH: 'WETH', BTC: 'cbBTC' }[a.key as string] ?? a.key
  check(!!code && symbol === wanted && decimals === a.decimals && (a.kind === 'stock') === (beacon !== zeroAddress), `${a.key}: token ${symbol}, ${decimals} decimals`)
  check(feedDecimals === 8 && about.replace(/^RH/, '').includes(a.key) && price > 0 && time - Number(round[3]) < 4 * 86_400 && (!mid || Math.abs(price / mid - 1) < 0.1), `${a.key}: price $${price.toFixed(2)} from "${about}"${mid ? `, Robinhood says $${mid.toFixed(2)}` : ''}`)
  plan.push({ key: a.key, token, feed: a.feed, beacon })
}
const weth = plan.find((p) => p.key === 'ETH')!.token

// ---- 2. Cost

const data = (n: string, args: unknown[]) => encodeDeployData({ ...artifact(n), args } as never)
const sizes = await Promise.all([data('Hub', [me, weth, WALLET_CAP, TOTAL_CAP]), data('Zap', [me, me]), data('Contest', [me])].map((d) => pub.estimateGas({ account: me, data: d })))
const gasPrice = await pub.getGasPrice()
const expected = sizes.reduce((a, b) => a + b, 0n) + GAS_PER_CALL * BigInt(plan.length + 8)
const cost = expected * gasPrice
const need = (cost * 3n) / 2n + KEEPER_MONEY
const balance = await pub.getBalance({ address: me })
const ethUsd = Number((await pub.readContract({ address: ASSETS[0].feed!, abi: feedAbi, functionName: 'latestRoundData' }))[1]) / 1e8
const show = (x: bigint) => `${Number(formatEther(x)).toFixed(6)} ETH ($${(Number(formatEther(x)) * ethUsd).toFixed(2)})`
console.log(`\nCost\n  Network fees, at most about ${show(cost)}\n  Safety key's own fee money ${show(KEEPER_MONEY)}\n  To have ready, with room for price changes ${show(need)}\n  The deployer holds ${show(balance)}\n`)
const progress = (existsSync(progressFile) ? JSON.parse(readFileSync(progressFile, 'utf8')) : {}) as { deployer?: string; startBlock?: number; Hub?: Hex; Zap?: Hex; Contest?: Hex }
if (progress.deployer && progress.deployer !== me) problems.push('an earlier run was started with another deployer key')
if (cost > MAX_FEE) problems.push(`the cost is above the limit of ${formatEther(MAX_FEE)} ETH (MAX_FEE_ETH)`)
if (problems.length) throw new Error(`Stopped, nothing was sent:\n  - ${problems.join('\n  - ')}`)
if (flag !== '--send') {
  console.log(balance < need && !progress.Hub ? `Everything is ready except the money: send ${formatEther(need - balance)} ETH on Robinhood Chain to ${me}.` : 'Everything is ready. Add --send to deploy.')
  process.exit(0)
}
if (balance < need && !progress.Hub) throw new Error(`Not enough ETH: ${show(need - balance)} more is needed at ${me}. Nothing was sent.`)

// ---- 3. Deploy, set up, hand over

let spent = 0n
async function done(hash: Hex, what: string) {
  const r = await pub.waitForTransactionReceipt({ hash })
  if (r.status !== 'success') throw new Error(`${what} failed: ${hash}`)
  spent += r.gasUsed * r.effectiveGasPrice
  console.log(`  ${what}  ${hash}`)
  if (spent > MAX_FEE) throw new Error('Stopped: the fee limit was reached. Check the network fee, then run this again to continue.')
  return r
}
const keep = () => writeFileSync(progressFile, JSON.stringify(progress, null, 2) + '\n')
async function deploy(n: 'Hub' | 'Zap' | 'Contest', args: unknown[]) {
  if (!progress[n]) {
    const { abi, bytecode } = artifact(n)
    progress[n] = getAddress((await done(await wallet.deployContract({ abi, bytecode, args }), `deploy ${n}`)).contractAddress!)
    keep()
  }
  return progress[n]!
}
const read = <T>(n: string, address: Hex, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi: artifact(n).abi, functionName, args } as never) as Promise<T>
async function send(n: string, address: Hex, functionName: string, args: unknown[]) {
  // Tried out first, so a mistake costs nothing.
  const { request } = await pub.simulateContract({ account, address, abi: artifact(n).abi, functionName, args } as never)
  return done(await wallet.writeContract(request as never), `${n}.${functionName}`)
}

progress.deployer ??= me
progress.startBlock ??= Number(await pub.getBlockNumber())
keep()
const hub = await deploy('Hub', [me, weth, WALLET_CAP, TOTAL_CAP])
const zap = await deploy('Zap', [me, hub])
const contest = await deploy('Contest', [me])
if ((await read<string>('Hub', hub, 'owner')) === me) {
  if (!(await read('Hub', hub, 'trusted', [zap]))) await send('Hub', hub, 'setTrusted', [zap, true])
  if ((await read('Hub', hub, 'guardian')) !== keeper) await send('Hub', hub, 'setGuardian', [keeper])
  for (const p of plan) if (!(await read<bigint>('Hub', hub, 'assetIdPlusOne', [p.token]))) await send('Hub', hub, 'listAsset', [p.token, p.feed, 0n, p.beacon])
}
if ((await read<string>('Zap', zap, 'owner')) === me && !(await read('Zap', zap, 'exchangeAllowed', [REAL.exchange]))) await send('Zap', zap, 'setExchange', [REAL.exchange, true])
if ((await pub.getBalance({ address: keeper })) < KEEPER_MONEY / 2n) await done(await wallet.sendTransaction({ to: keeper, value: KEEPER_MONEY }), 'fee money for the safety key')

// ---- 4. Read everything back before letting go of control

console.log('\nReading the result back')
const assets: Deployment['assets'] = []
for (const p of plan) {
  const id = Number(await read<bigint>('Hub', hub, 'assetIdPlusOne', [p.token])) - 1
  const x = await pub.readContract({ address: hub, abi: hubAbi, functionName: 'getAsset', args: [BigInt(id)] })
  check(id >= 0 && x.enabled && getAddress(x.feed) === getAddress(p.feed) && getAddress(x.beacon) === p.beacon && x.codeId === (await pub.readContract({ address: hub, abi: hubAbi, functionName: 'codeIdOf', args: [p.token, p.beacon] })), `${p.key} is listed as token ${id}`)
  assets.push({ key: p.key, id, token: p.token })
}
assets.sort((a, b) => a.id - b.id)
check((await read<bigint>('Hub', hub, 'walletCapUsd')) === WALLET_CAP && (await read<bigint>('Hub', hub, 'totalCapUsd')) === TOTAL_CAP, 'limits are $10 per wallet and $200 in total')
check((await read<number>('Hub', hub, 'feeBps')) === 50, 'the trading fee is 0.5%')
check((await read<string>('Hub', hub, 'weth')) === weth && (await read<string>('Zap', zap, 'hub')) === hub && (await read<boolean>('Hub', hub, 'trusted', [zap])) && (await read<boolean>('Zap', zap, 'exchangeAllowed', [REAL.exchange])), 'dollar trading is connected')
if (problems.length) throw new Error(`Control was NOT handed over, because these are wrong:\n  - ${problems.join('\n  - ')}`)
for (const [n, address] of [['Hub', hub], ['Zap', zap], ['Contest', contest]] as const) {
  if ((await read<string>(n, address, 'owner')) === me) await send(n, address, 'transferOwnership', [owner])
  if ((await read<string>(n, address, 'owner')) !== owner) throw new Error(`${n} does not belong to ${owner}`)
}
const out: Deployment = { network: 'mainnet', chainId: chain.id, startBlock: progress.startBlock, owner, hub, zap, contest, weth, dollars: REAL.dollars, exchange: REAL.exchange, assets }
writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n')

// What is left goes to the owner. A little stays behind to pay for this last step.
const left = await pub.getBalance({ address: me })
const gas = await pub.estimateGas({ account: me, to: owner, value: 1n })
const price = (await pub.getGasPrice()) * 2n
if (left > gas * price * 2n) await done(await wallet.sendTransaction({ to: owner, value: left - gas * price, gas, maxFeePerGas: price, maxPriorityFeePerGas: 0n }), 'return the unused ETH to the owner')
rmSync(progressFile)
console.log(`\nDone. Fees paid ${show(spent)}. Everything belongs to ${owner}. Saved shared/deployments/${name}.json`)
