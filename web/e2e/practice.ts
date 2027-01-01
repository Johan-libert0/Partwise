// Prepares a PRIVATE COPY of the real network for the Version 2.0 browser tests. Never touches the real one.
//   anvil --fork-url https://rpc.mainnet.chain.robinhood.com --chain-id 4663 --auto-impersonate
//   node web/e2e/practice.ts   →   shared/deployments/practice.json
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createPublicClient, encodeFunctionData, erc20Abi, http, numberToHex, parseEther, type Address, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { REAL } from '../../shared/assets.ts'
import { mainnet } from '../../shared/chains.ts'
import { PRACTICE } from './wallet.ts'

const url = 'http://127.0.0.1:8545'
const pub = createPublicClient({ chain: mainnet, transport: http(url), pollingInterval: 50 })
const rpc = (method: string, params: unknown[] = []) => pub.request({ method, params } as never) as Promise<any>
if (!/anvil/i.test(await rpc('web3_clientVersion'))) throw new Error('This is not a private copy.')

const key = generatePrivateKey() // used once, on the copy only
await rpc('anvil_setBalance', [privateKeyToAddress(key), numberToHex(parseEther('0.0006'))])
execFileSync(process.execPath, [fileURLToPath(new URL('../../backend/src/deploy-real.ts', import.meta.url)), PRACTICE[0], '--send'], {
  stdio: 'inherit', env: { ...process.env, RPC_URL: url, DEPLOYER_KEY: key, KEEPER_ADDRESS: PRACTICE[4] },
})
// Practice people: a little ETH, and USDG borrowed on the copy from a large holder.
const rich: Address = '0x8366a39CC670B4001A1121B8F6A443A643e40951'
await rpc('anvil_setBalance', [rich, numberToHex(parseEther('1'))])
for (const who of PRACTICE) {
  await rpc('anvil_setBalance', [who, numberToHex(parseEther('0.05'))])
  const hash = (await rpc('eth_sendTransaction', [{ from: rich, to: REAL.dollars, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [who, 50_000_000n] }) }])) as Hex
  if ((await pub.waitForTransactionReceipt({ hash })).status !== 'success') throw new Error('No dollars')
}
console.log('Practice wallets hold 0.05 ETH and 50 USDG each.')
