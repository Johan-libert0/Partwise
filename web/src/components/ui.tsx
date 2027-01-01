import { useEffect, useRef, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Asset } from '../lib/config.ts'
import { span } from '../lib/format.ts'
import { useNow } from '../lib/data.ts'
import { Shine } from './Shine.tsx'
import { Lines } from './Waves.tsx'

const PATHS = {
  portfolio: 'M3 7h18v13H3zM8 7V4h8v3M3 12h18', create: 'M12 5v14M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6L6 18', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  fold: 'M4 4h16v16H4zM9 4v16M15 10l-2 2 2 2', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', out: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-9 9',
} as const
type IconName = keyof typeof PATHS
export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

// The three kinds of button: an action, a page of this site, another website. Each carries the edge light.
export const Button = ({ children, type = 'button', ...p }: ComponentProps<'button'>) => <button type={type} {...p}><Shine />{children}</button>
export const LinkButton = ({ children, ...p }: ComponentProps<typeof Link>) => <Link {...p}><Shine />{children}</Link>
export const AButton = ({ children, ...p }: ComponentProps<'a'>) => <a {...p}><Shine />{children}</a>

export const color = (i: number) => `var(--p${Math.min(i, 8)})`
/** The share a block needs before its label fits. */
const room = (name: string) => 0.03 + name.length * 0.018
/** The market drawn to scale: each block is as wide as its part's share of the price. */
export function Blocks({ shares, names, size, focus, enter }: { shares: number[]; names?: string[]; size?: 'tall' | 'low'; focus?: number | null; enter?: boolean }) {
  return (
    <div className={`blocks ${size ?? ''} ${enter ? 'enter' : ''}`} aria-hidden="true" data-focus={focus ?? undefined}>
      {shares.map((s, i) => <span key={i} data-on={focus === i} style={{ '--w': Math.max(s, 0.004), '--c': color(i), '--t': `var(--t${Math.min(i, 8)})`, '--i': i } as CSSProperties}>{names && s > room(names[i]) && <b data-roomy={s > 2 * room(names[i])}>{names[i]}</b>}</span>)}
    </div>
  )
}
export const Swatch = ({ i }: { i: number }) => <span className="swatch" style={{ background: color(i) }} aria-hidden="true" />
export const Coin = ({ asset, size }: { asset: Asset; size?: 's' }) => <span className="coin" data-size={size} data-long={asset.symbol.length > 4 || undefined} aria-hidden="true">{asset.symbol}</span>

export function Note({ kind, icon = 'info', children }: { kind?: 'warn' | 'stop'; icon?: IconName; children: ReactNode }) {
  return <div className={`note ${kind ?? ''}`} role={kind === 'stop' ? 'alert' : undefined}><Icon name={icon} size={20} /><div className="grow">{children}</div></div>
}
export const Empty = ({ title, page, children }: { title: string; page?: boolean; children?: ReactNode }) => <div className="empty">{page ? <h1>{title}</h1> : <h2>{title}</h2>}{children}</div>
export const Skeleton = ({ h = 180 }: { h?: number }) => <div className="skeleton" style={{ height: h }} role="status"><span className="sr">Loading</span></div>
export const Problem = ({ error }: { error: unknown }) =>
  error ? <Note kind="stop">The network is not answering, so some figures may be missing. We keep trying automatically.</Note> : null

export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; name: string }[]; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}
    </div>
  )
}

/** `ask`: a question whose own buttons close it, so it has no cross. */
export function Modal({ open, onClose, title, ask, children }: { open: boolean; onClose: () => void; title: string; ask?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      {open && <Lines />}
      {open && <div className="card"><div className="row between"><h2>{title}</h2>{!ask && <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>}</div>{children}</div>}
    </dialog>
  )
}

export function AmountInput({ id, label, value, onChange, unit, max, note, error }: {
  id: string; label: string; value: string; onChange: (v: string) => void; unit: string; max?: { text: string; value: string }; note?: ReactNode; error?: string | null
}) {
  return (
    <div className="field">
      <div className="row between"><label htmlFor={id} className="field-label">{label}</label>
        {max && <button type="button" className="link-btn small" onClick={() => onChange(max.value)} aria-label={`Max ${max.text} ${unit}`}>Max {max.text}</button>}
      </div>
      <div className="amount">
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={value} aria-invalid={!!error} aria-describedby={error || note ? `${id}-n` : undefined}
          onChange={(e) => /^[\d.,]*$/.test(e.target.value) && onChange(e.target.value)} />
        <span className="unit">{unit}</span>
      </div>
      {error ? <p className="bad" id={`${id}-n`}>{error}</p> : note ? <p className="hint" id={`${id}-n`}>{note}</p> : null}
    </div>
  )
}
export function Countdown({ to }: { to: number }) {
  const now = useNow()
  return <>{span(to - now)}</>
}
export const Change = ({ value, suffix }: { value: number | null | undefined; suffix?: string }) =>
  value == null || !Number.isFinite(value) ? <span className="muted">–</span> : (
    <span className={value > 0.00005 ? 'up' : value < -0.00005 ? 'down' : 'muted'}>{`${value > 0.00005 ? '▲ ' : value < -0.00005 ? '▼ ' : ''}${(Math.abs(value) * 100).toFixed(2)}%${suffix ? ` ${suffix}` : ''}`}</span>
  )
