// Stock Tokens may not be offered in some countries. On the real network, people confirm this once before they put money in.
// Selling and withdrawing never ask, so nobody can be locked in.
import { useSyncExternalStore } from 'react'
import { IS_TEST, type Asset } from '../lib/config.ts'

const KEY = 'stock-tokens-allowed'
let yes = false
try { yes = localStorage.getItem(KEY) === 'yes' } catch { /* storage is optional */ }
const subs = new Set<() => void>()
const set = (v: boolean) => {
  yes = v
  try { if (v) localStorage.setItem(KEY, 'yes'); else localStorage.removeItem(KEY) } catch { /* optional */ }
  subs.forEach((f) => f())
}
/** True while this person still has to confirm before depositing this token. */
export function useStockCheck(a: Asset): boolean {
  const ok = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => yes)
  return !IS_TEST && a.kind === 'stock' && !ok
}
export function StockCheck({ asset }: { asset: Asset }) {
  const needed = useStockCheck(asset)
  if (IS_TEST || asset.kind !== 'stock') return null
  return (
    <label className="agree">
      <input type="checkbox" checked={!needed} onChange={(e) => set(e.target.checked)} />
      <span>I am not a US person, and I do not live in the US, Canada, the UK, Switzerland or any other country where <a href="https://robinhood.com/rhj/stocktokens/" target="_blank" rel="noreferrer">Stock Tokens</a> are not offered.</span>
    </label>
  )
}
