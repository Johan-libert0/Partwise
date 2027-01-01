// Finds browser wallets by the open EIP-6963 standard, so any installed wallet appears by name.
import { useSyncExternalStore } from 'react'
import { createWalletClient, custom, getAddress, numberToHex, type Address, type EIP1193Provider } from 'viem'
import { CHAIN, explorer, pub } from './config.ts'

export type Found = { id: string; name: string; icon: string; provider: EIP1193Provider }
type State = { found: Found[]; address: Address | null; chainId: number | null; walletId: string | null; connecting: string | null }

let state: State = { found: [], address: null, chainId: null, walletId: null, connecting: null }
const subs = new Set<() => void>()
const set = (s: Partial<State>) => {
  state = { ...state, ...s }
  subs.forEach((f) => f())
}
export const useWallet = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state)

let active: Found | null = null
let stop: (() => void) | null = null
const remember = (id: string | null) => {
  try {
    if (id) localStorage.setItem('wallet', id)
    else localStorage.removeItem('wallet')
  } catch { /* storage is optional */ }
}
const last = () => {
  try {
    return localStorage.getItem('wallet')
  } catch {
    return null
  }
}

/** Set just before switching between real and test money: the wallet is then asked, once, to change network too. */
const ASK = 'ask-network'
export const askAfterLoad = () => {
  try { sessionStorage.setItem(ASK, '1') } catch { /* the "Switch network" button is there instead */ }
}
const wasSwitched = () => {
  try {
    const yes = sessionStorage.getItem(ASK) === '1'
    sessionStorage.removeItem(ASK)
    return yes
  } catch {
    return false
  }
}

export function startWallets() {
  let ask = wasSwitched()
  const back = async (w: Found) => {
    await attach(w, true)
    if (ask && state.address && state.chainId !== CHAIN.id) {
      ask = false
      await switchNetwork()
    }
  }
  // The browser's Back button can bring back a page as it was left, with the wallet's old network.
  window.addEventListener('pageshow', (e) => { if (e.persisted && active) void attach(active, true).catch(() => {}) })
  window.addEventListener('eip6963:announceProvider', (e) => {
    const { info, provider } = (e as CustomEvent).detail
    if (state.found.some((f) => f.id === info.rdns)) return
    // Icons must be embedded images, so a wallet can never load something from elsewhere.
    const icon = String(info.icon ?? '').startsWith('data:image/') ? info.icon : ''
    const w: Found = { id: info.rdns, name: String(info.name).slice(0, 40), icon, provider }
    set({ found: [...state.found, w] })
    if (last() === w.id && !state.address) void back(w).catch(() => {})
  })
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  setTimeout(() => {
    const old = (window as any).ethereum as EIP1193Provider | undefined
    if (old && state.found.length === 0) {
      const w: Found = { id: 'injected', name: 'Browser wallet', icon: '', provider: old }
      set({ found: [w] })
      if (last() === w.id) void back(w).catch(() => {})
    }
  }, 400)
}

async function attach(w: Found, silent: boolean) {
  const accounts = (await w.provider.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' } as never)) as string[]
  if (!accounts.length) return
  stop?.()
  active = w
  const chainId = Number(await w.provider.request({ method: 'eth_chainId' }))
  const onAccounts = (a: readonly string[]) => (a.length ? set({ address: getAddress(a[0]) }) : disconnect())
  const onChain = (c: string) => set({ chainId: Number(c) })
  w.provider.on('accountsChanged', onAccounts as never)
  w.provider.on('chainChanged', onChain as never)
  stop = () => {
    w.provider.removeListener('accountsChanged', onAccounts as never)
    w.provider.removeListener('chainChanged', onChain as never)
  }
  remember(w.id)
  set({ address: getAddress(accounts[0]), chainId, walletId: w.id })
}

export async function connect(w: Found) {
  set({ connecting: w.id })
  try {
    await attach(w, false)
    if (state.chainId !== CHAIN.id) await switchNetwork().catch(() => {})
  } finally {
    set({ connecting: null })
  }
}
export function disconnect() {
  stop?.()
  stop = null
  active = null
  remember(null)
  set({ address: null, chainId: null, walletId: null })
}

export async function switchNetwork() {
  if (!active) throw new Error('Connect a wallet first.')
  const chainId = numberToHex(CHAIN.id)
  try {
    await active.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  } catch (e) {
    if ((e as { code?: number }).code === 4001) throw e
    await active.provider.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId, chainName: CHAIN.name, nativeCurrency: CHAIN.nativeCurrency, rpcUrls: [...CHAIN.rpcUrls.default.http], blockExplorerUrls: explorer('') ? [explorer('')!] : undefined }],
    } as never)
  }
  set({ chainId: Number(await active.provider.request({ method: 'eth_chainId' })) })
}

export function walletClient() {
  if (!active || !state.address) throw new Error('Connect a wallet first.')
  return createWalletClient({ account: state.address, chain: CHAIN, transport: custom(active.provider) })
}
export { pub }
