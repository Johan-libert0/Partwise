import { defineChain } from 'viem'

const eth = { name: 'Ether', symbol: 'ETH', decimals: 18 }

export const mainnet = defineChain({
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: eth,
  rpcUrls: { default: { http: ['https://rpc.mainnet.chain.robinhood.com'] } },
  blockExplorers: { default: { name: 'Explorer', url: 'https://robinhoodchain.blockscout.com' } },
  contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } },
})

export const testnet = defineChain({
  id: 46630,
  name: 'Robinhood Chain Testnet',
  nativeCurrency: eth,
  rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com'] } },
  blockExplorers: { default: { name: 'Explorer', url: 'https://explorer.testnet.chain.robinhood.com' } },
  contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } },
  testnet: true,
})

export const local = defineChain({
  id: 31337,
  name: 'Local development',
  nativeCurrency: eth,
  rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
  testnet: true,
})

export const CHAINS = { mainnet, testnet, local }
