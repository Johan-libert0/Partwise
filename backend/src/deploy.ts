// Deploys everything and writes shared/deployments/<network>.json.
//   node backend/src/deploy.ts local     (a local test chain on port 8545)
//   node backend/src/deploy.ts testnet   (Robinhood Chain Testnet)
// The key comes from DEPLOYER_KEY or .secrets/deployer.key. It is never printed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, getAddress, http, zeroAddress, type Abi, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ASSETS, STOCK_BEACON, type Deployment } from '../../shared/assets.ts'
import { CHAINS } from '../../shared/chains.ts'
import { readPrices } from './prices.ts'

const network = process.argv[2] as 'local' | 'testnet'
if (network !== 'local' && network !== 'testnet') throw new Error('Usage: deploy.ts local|testnet. For the real network, see deploy-real.ts.')
const root = new URL('../../', import.meta.url)
const chain = CHAINS[network]

const LOCAL_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' // public Anvil test key
const keyFile = new URL('.secrets/deployer.key', root)
const key = (process.env.DEPLOYER_KEY ?? (network === 'local' ? LOCAL_KEY : readFileSync(keyFile, 'utf8').trim())) as Hex
const account = privateKeyToAccount(key)
const pub = createPublicClient({ chain, transport: http(process.env.RPC_URL), pollingInterval: 300 })
const wallet = createWalletClient({ account, chain, transport: http(process.env.RPC_URL) })

const found = await pub.getChainId()
if (found !== chain.id) throw new Error(`Wrong network: expected ${chain.id}, found ${found}`)

const artifact = (name: string) =>
  JSON.parse(readFileSync(new URL(`shared/artifacts/${name}.json`, root), 'utf8')) as { abi: Abi; bytecode: Hex }

let gas = 0n
let fee = 0n
async function done(hash: Hex, what: string) {
  const r = await pub.waitForTransactionReceipt({ hash })
  if (r.status !== 'success') throw new Error(`${what} failed: ${hash}`)
  gas += r.gasUsed
  fee += r.gasUsed * r.effectiveGasPrice
  console.log(`  ${what}  ${hash}`)
  return r
}
async function deploy(name: string, args: unknown[] = []) {
  const { abi, bytecode } = artifact(name)
  const r = await done(await wallet.deployContract({ abi, bytecode, args }), `deploy ${name}`)
  return getAddress(r.contractAddress!)
}
async function send(name: string, address: Hex, functionName: string, args: unknown[]) {
  const { abi } = artifact(name)
  // Simulate first so a mistake costs nothing.
  const { request } = await pub.simulateContract({ account, address, abi, functionName, args } as never)
  return done(await wallet.writeContract(request as never), `${name}.${functionName}`)
}
const read = (name: string, address: Hex, functionName: string, args: unknown[] = []) =>
  pub.readContract({ address, abi: artifact(name).abi, functionName, args } as never)

if (network === 'local') {
  // The live networks have a shared "read many values at once" contract. Give the local chain the same one.
  const address = '0xcA11bde05977b3631167028862bE2a173976CA11'
  const real = createPublicClient({ chain: CHAINS.testnet, transport: http() })
  const code = await real.getCode({ address })
  await pub.request({ method: 'anvil_setCode', params: [address, code] } as never)
}

console.log(`Deploying to ${chain.name} from ${account.address}`)
const startBlock = Number(await pub.getBlockNumber())
const prices = await readPrices()
const missing = ASSETS.filter((a) => !prices[a.key])
if (missing.length) throw new Error(`No live price for ${missing.map((a) => a.key).join(', ')}`)

const me = account.address
// The low-power key for the background job. It can start a 48-hour hold and update test prices, nothing else.
const keeperFile = new URL('.secrets/keeper.key', root)
const keeper = process.env.KEEPER_ADDRESS ?? (network === 'testnet' && existsSync(keeperFile) ? privateKeyToAccount(readFileSync(keeperFile, 'utf8').trim() as Hex).address : undefined)
const usd8 = (x: number) => BigInt(Math.round(x * 1e8))
const weth = await deploy('TestWETH')
// V1 limits are in test dollars. The real network's limits are in deploy-real.ts.
const hub = await deploy('Hub', [me, weth, usd8(2_500), usd8(50_000)])
const feeds = await deploy('TestFeeds', [me])
const dollars = await deploy('TestToken', [me, 'Test Dollars (no value)', 'tUSD', 6])
const desk = await deploy('TestDesk', [hub, dollars])
const zap = await deploy('Zap', [me, hub])
const contest = await deploy('Contest', [me])
await send('TestToken', dollars, 'setMinter', [desk, true])
await send('Hub', hub, 'setTrusted', [zap, true])
await send('Zap', zap, 'setExchange', [desk, true])
await send('Hub', hub, 'setGuardian', [(keeper ?? me) as Hex])

const assets: Deployment['assets'] = []
for (const [i, a] of ASSETS.entries()) {
  const official = a.origin === 'official' && network === 'testnet'
  let token: Hex
  if (a.origin === 'wrapped') token = weth
  else if (official) token = a.testToken!
  else {
    token = await deploy('TestToken', [me, `Test ${a.name} (no value)`, `t${a.key}`, a.decimals])
    await send('TestToken', token, 'setMinter', [desk, true])
  }
  await send('TestFeeds', feeds, 'add', [usd8(prices[a.key]!.price)])
  const feed = (await read('TestFeeds', feeds, 'feeds', [BigInt(i)])) as Hex
  await send('Hub', hub, 'listAsset', [token, feed, 0n, official ? STOCK_BEACON : zeroAddress])
  assets.push({ key: a.key, id: i, token })
}
if (keeper) {
  await send('TestFeeds', feeds, 'setUpdater', [keeper])
  await done(await wallet.sendTransaction({ to: keeper as Hex, value: 800_000_000_000_000n }), 'send the job key a little test ETH')
}

const out: Deployment = { network, chainId: chain.id, startBlock, owner: me, hub, zap, contest, weth, desk, dollars, feeds, assets }
mkdirSync(new URL('shared/deployments/', root), { recursive: true })
const file = new URL(`shared/deployments/${network}.json`, root)
if (network === 'testnet' && existsSync(file)) writeFileSync(new URL(`shared/deployments/testnet-previous-${Date.now()}.json`, root), readFileSync(file))
writeFileSync(file, JSON.stringify(out, null, 2) + '\n')
console.log(`Done. Gas ${gas}, fees ${Number(fee) / 1e18} ETH. Saved shared/deployments/${network}.json`)
