import { createPublicClient, http } from 'viem'
import { ASSETS, type AssetInfo, type AssetKey, type Deployment } from '../../../shared/assets.ts'
import { CHAINS, mainnet } from '../../../shared/chains.ts'

/** One version, or both: real money first, then test money. */
declare const __DEPLOYMENTS__: Deployment[]

/** The name of the site. It also stands in index.html. */
export const BRAND = 'Partwise'
/** The address on shared pictures. */
export const SITE = 'partwise.lol'
/** The site's page on X. While this is empty, the icon in the sidebar shows but leads nowhere. */
export const X_URL: string = 'https://x.com/PartwiseApp'
/** True if this site holds both versions, so visitors can switch. */
export const BOTH = __DEPLOYMENTS__.length > 1
/** Test money lives under /test. Everything else is real money, so an address always means one version. */
export const TEST_PATH = '/test'
export const BASE = BOTH && typeof location !== 'undefined' && (location.pathname === TEST_PATH || location.pathname.startsWith(`${TEST_PATH}/`)) ? TEST_PATH : ''
/** Fixed for as long as the page is loaded. Switching loads the page again, so figures and orders of the two versions never meet. */
export const D = __DEPLOYMENTS__[BASE ? 1 : 0]
export const CHAIN = CHAINS[D.network]
export const IS_TEST = D.network !== 'mainnet'
export const DATA_URL = (import.meta.env.VITE_DATA_URL as string | undefined)?.replace(/\/$/, '') || '/data'
const rpc = (!BASE && (import.meta.env.VITE_RPC_URL as string | undefined)) || undefined

export const pub = createPublicClient({ chain: CHAIN, transport: http(rpc, { batch: true, retryCount: 3 }), batch: { multicall: true }, pollingInterval: 1_000 })
/** The real network, only ever read: Chainlink's prices are published there. */
export const real = D.network === 'mainnet' ? pub : createPublicClient({ chain: mainnet, transport: http(undefined, { batch: true, retryCount: 2 }), batch: { multicall: true } })

// Network time. Blocks are only made when someone sends a transaction, so an old block does not mean the clock stopped.
// The newest block seen shows how far this computer's clock is off; an old one tells us nothing, so the computer's clock is used.
let best = -Infinity
export function sawBlock(timestamp: bigint) {
  best = Math.max(best, Number(timestamp) - Date.now() / 1000)
}
export const networkTime = () => Math.floor(Date.now() / 1000 + (best > -90 ? best : 0))

/** Never ahead of the network, even if this computer's clock is fast. Used where being early would cause a 48-hour hold. */
export const provenTime = () => (best === -Infinity ? 0 : Math.floor(Date.now() / 1000 + best))

export type Asset = AssetInfo & { id: number; token: `0x${string}`; symbol: string }
export const assets: Asset[] = D.assets.map((a) => {
  const info = ASSETS.find((x) => x.key === a.key)!
  return { ...info, ...a, symbol: a.key }
})
export const assetById = (id: number) => assets.find((a) => a.id === id)
export const assetByKey = (key: AssetKey | string) => assets.find((a) => a.key === key)
export const explorer = (path: string) => {
  const c = CHAIN as { blockExplorers?: { default: { url: string } } }
  return c.blockExplorers ? `${c.blockExplorers.default.url}/${path}` : null
}
