import { formatUnits, parseUnits } from 'viem'

const cache = new Map<string, Intl.NumberFormat>()
const nf = (o: Intl.NumberFormatOptions) => {
  const k = JSON.stringify(o)
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat('en-US', o))
  return cache.get(k)!
}

export function usd(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return '–'
  const a = Math.abs(x)
  if (a >= 1e6) return nf({ style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 }).format(x)
  if (a > 0 && a < 0.01) return (x < 0 ? '-$' : '$') + nf({ maximumSignificantDigits: 3 }).format(a)
  if (a > 0 && a < 1) return nf({ style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(x)
  return nf({ style: 'currency', currency: 'USD' }).format(x)
}
export function num(x: number | null | undefined, digits = 4): string {
  if (x == null || !Number.isFinite(x)) return '–'
  const a = Math.abs(x)
  if (a >= 1e6) return nf({ notation: 'compact', maximumFractionDigits: 2 }).format(x)
  if (a > 0 && a < 0.001) return nf({ maximumSignificantDigits: 3 }).format(x)
  return nf({ maximumFractionDigits: a >= 1000 ? 2 : digits }).format(x)
}
export const pct = (x: number | null | undefined, digits = 1) =>
  x == null || !Number.isFinite(x) ? '–' : nf({ style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x)
export const signedPct = (x: number | null | undefined) =>
  x == null || !Number.isFinite(x) ? '–' : nf({ style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(x)
export const signedUsd = (x: number) => (Math.abs(x) < 0.005 ? '$0.00' : nf({ style: 'currency', currency: 'USD', signDisplay: 'exceptZero', ...(Math.abs(x) >= 1e6 ? { notation: 'compact', maximumFractionDigits: 2 } : {}) }).format(x))
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
export const toNum = (x: bigint, decimals: number) => Number(formatUnits(x, decimals))
/** Reads what a person typed. Returns null if it is not a positive amount. */
export function toUnits(s: string, decimals: number): bigint | null {
  const t = s.trim().replace(/,/g, '')
  if (!/^\d*\.?\d*$/.test(t) || !/\d/.test(t)) return null
  const [whole, frac = ''] = t.split('.')
  const v = parseUnits(`${whole || '0'}.${frac.slice(0, decimals) || '0'}`, decimals)
  return v > 0n ? v : null
}
/** Exact amount as plain text for an input box. */
export const plain = (x: bigint, decimals: number) => formatUnits(x, decimals)
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`
  return date(ms)
}
export const date = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const dateTime = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export function span(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`
}
