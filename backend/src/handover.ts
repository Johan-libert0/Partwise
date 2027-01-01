// Gives control of every contract to another wallet.   node backend/src/handover.ts testnet 0xNewOwner
import { readFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ASSETS, type Deployment } from '../../shared/assets.ts'
import { CHAINS } from '../../shared/chains.ts'

const [network, to] = process.argv.slice(2)
if (network !== 'testnet' || !to) throw new Error('Usage: handover.ts testnet 0xNewOwner')
const next = getAddress(to)
const root = new URL('../../', import.meta.url)
const D = JSON.parse(readFileSync(new URL(`shared/deployments/${network}.json`, root), 'utf8')) as Deployment
const account = privateKeyToAccount((process.env.DEPLOYER_KEY ?? readFileSync(new URL('.secrets/deployer.key', root), 'utf8').trim()) as Hex)
const transport = http(process.env.RPC_URL)
const pub = createPublicClient({ chain: CHAINS[network], transport, pollingInterval: 300 })
const wallet = createWalletClient({ account, chain: CHAINS[network], transport })
const abi = parseAbi(['function owner() view returns (address)', 'function transferOwnership(address) payable'])
for (const [name, address] of Object.entries({ Hub: D.hub, Zap: D.zap, Contest: D.contest, TestFeeds: D.feeds!, 'Test dollars': D.dollars!, ...Object.fromEntries(D.assets.filter((a) => ASSETS.find((x) => x.key === a.key)!.origin === 'ours').map((a) => [`Test ${a.key}`, a.token])) })) {
  if ((await pub.readContract({ address, abi, functionName: 'owner' })) !== next) {
    const { request } = await pub.simulateContract({ account, address, abi, functionName: 'transferOwnership', args: [next] })
    await pub.waitForTransactionReceipt({ hash: await wallet.writeContract(request) })
  }
  const now = await pub.readContract({ address, abi, functionName: 'owner' })
  if (now !== next) throw new Error(`${name} still belongs to ${now}`)
  console.log(`  ${name} now belongs to ${next}`)
}
