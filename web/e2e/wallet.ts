import type { Page } from '@playwright/test'

/** Adds a test wallet that announces itself like a real browser wallet and signs with a public Anvil account. */
export async function addWallet(page: Page, account: string, { connected = true, chainId = 31337 } = {}) {
  await page.addInitScript(({ account, connected, chainId }) => {
    if (connected) try { localStorage.setItem('wallet', 'test.wallet') } catch { /* not ready */ }
    const listeners: Record<string, ((x: unknown) => void)[]> = {}
    let chain = chainId
    const w = window as any
    w.__reject = false
    const provider = {
      on: (e: string, f: (x: unknown) => void) => { (listeners[e] ??= []).push(f) },
      removeListener: (e: string, f: (x: unknown) => void) => { listeners[e] = (listeners[e] ?? []).filter((x) => x !== f) },
      async request({ method, params }: { method: string; params?: any[] }) {
        if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account]
        if (method === 'eth_chainId') return '0x' + chain.toString(16)
        if (method === 'wallet_switchEthereumChain') {
          chain = Number(params![0].chainId)
          listeners.chainChanged?.forEach((f) => f(params![0].chainId))
          return null
        }
        if (method === 'eth_sendTransaction' && w.__reject) throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
        const r = await fetch('http://127.0.0.1:8545', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then((x) => x.json())
        if (r.error) throw Object.assign(new Error(r.error.message), r.error)
        return r.result
      },
    }
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: { uuid: 'test', name: 'Test wallet', icon: '', rdns: 'test.wallet' }, provider }) }))
    window.addEventListener('eip6963:requestProvider', announce)
    announce()
  }, { account, connected, chainId })
}
export const ACCOUNTS = ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', '0x90F79bf6EB2c4f870365E785982E1f101E93b906', '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65']
/** Wallets that exist only on a private copy of the real network. The first is the owner, the last the safety key. */
export const PRACTICE = ['0xa11ce00000000000000000000000000000000001', '0xA11CE00000000000000000000000000000000002', '0xA11Ce00000000000000000000000000000000003', '0xa11CE00000000000000000000000000000000004', '0xA11cE00000000000000000000000000000000005'] as const
/** Test money sits under /test when the site holds both versions. AT=/test runs the Version 1 tests there. */
const AT = process.env.AT ?? ''
export const at = (path: string) => (AT && path === '/' ? AT : AT + path)
