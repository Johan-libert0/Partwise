// Every chart over time on this site: React Bits ActivityRibbon, fed with real records.
import { useMemo, useState } from 'react'
import { useNow } from '../lib/data.ts'
import { profitHistory, type PricePoint } from '../lib/book.ts'
import { assetById, type Asset } from '../lib/config.ts'
import { useRounds } from '../lib/feeds.ts'
import { pct, signedPct, signedUsd, usd } from '../lib/format.ts'
import type { Row } from '../lib/history.ts'
import { lasted, limits, sample, totals, type Sample } from '../lib/series.ts'
import ActivityRibbon from './ActivityRibbon.jsx'
import { Empty, Skeleton, Tabs } from './ui.tsx'

const DAY = 86_400
type Range = '1' | '7' | '30' | 'all'
const NAMES: Record<Range, string> = { 1: '24 h', 7: '7 days', 30: '30 days', all: 'All' }
const Ranges = ({ value, onChange, options }: { value: Range; onChange: (r: Range) => void; options: Range[] }) =>
  options.length > 1 ? <Tabs label="Time shown" value={value} onChange={onChange} options={options.map((id) => ({ id, name: NAMES[id] }))} /> : null
/** Whole ranges that fit inside the record, then all of it. */
const rangesFor = (age: number): Range[] => [...(['1', '7', '30'] as const).filter((r) => Number(r) * DAY < age), 'all']

const plainScale = (v: number) => usd(v).replace(/\.00$/, '')
type Props = {
  label: string; samples: Sample[]; format: (v: number) => string; scale?: (v: number) => string; unit?: string | ((s: Sample, last: boolean) => string)
  /** 'fit' follows the values, 'zero' starts at nothing. */
  from?: 'fit' | 'zero'; cap?: number; height?: number; change?: 'percent' | 'dollars' | 'none'
}
export function Ribbon({ label, samples, format, scale = format, unit = '', from = 'fit', cap, height = 210, change = 'percent' }: Props) {
  // The reading follows the newest value unless someone is looking at an earlier moment.
  const [at, setAt] = useState<number | null>(null)
  const end = samples.length - 1
  const domain = useMemo(() => (from === 'fit' ? limits(samples.map((s) => s.value), cap) : undefined), [samples, from, cap])
  const found = at === null ? -1 : samples.findLastIndex((s) => s.time <= at)
  const i = found < 0 ? end : found
  const [now, before] = [samples[i], samples[i - 1]]
  if (!now) return null
  const over = before && `in ${lasted(now.time - before.time)}`
  const delta = !before || change === 'none' ? null
    : change === 'dollars' ? { value: Math.abs(now.value - before.value) < 0.005 ? 0 : now.value - before.value, text: `${signedUsd(now.value - before.value)} ${over}` }
    : before.value > 0 ? { value: Math.abs(now.value / before.value - 1) < 0.00005 ? 0 : now.value - before.value, text: `${signedPct(now.value / before.value - 1)} ${over}` } : null
  return (
    <ActivityRibbon data={samples} index={i} onIndexChange={(n) => setAt(n === end ? null : samples[n].time)} onRelease={() => setAt(null)} label={label}
      unit={typeof unit === 'string' ? unit : unit(now, i === end)} formatValue={format} formatScale={scale} domain={domain} delta={delta} color="var(--ink)" width="100%" height={height} />
  )
}

/** What one part is worth as a share of its token: one record for each trade. */
export function ShareChart({ points, name, symbol }: { points: PricePoint[]; name: string; symbol: string }) {
  const now = Math.floor(useNow() / 60) * 60
  const [range, setRange] = useState<Range>('all')
  const options = rangesFor(now - (points[0]?.time ?? now))
  const use = options.includes(range) ? range : 'all'
  const samples = useMemo(() => sample(points, use === 'all' ? 0 : now - Number(use) * DAY, Math.max(now, points[points.length - 1]?.time ?? 0)), [points, use, now])
  return <><Ribbon label={name} samples={samples} format={asShare} scale={asShortShare} unit={`of one ${symbol}`} cap={1} /><Ranges value={use} onChange={setRange} options={options} /></>
}
const asShare = (v: number) => pct(v, 2)
const asShortShare = (v: number) => `${Number((v * 100).toFixed(2))}%`

/** A real stock or crypto price. Up to 7 days come from Chainlink's own records, longer ranges from daily closing prices. */
export function PriceChart({ asset, closes, latest }: { asset: Asset; closes?: [number, number][]; latest?: { price: number; at: string } }) {
  const [range, setRange] = useState<Range>('7')
  const short = range === '1' || range === '7'
  const { points, failed } = useRounds(asset, Number(range === '1' ? 1 : 7), !!asset.feed && short)
  useNow() // redraw as time passes; real prices follow the real clock
  const now = Math.floor(Date.now() / 60_000) * 60
  const live = !!asset.feed && !failed
  const use: Range = live || !short ? range : '30'
  const samples = useMemo((): Sample[] => {
    if (use === '1' || use === '7') return points ? sample(points, now - Number(use) * DAY, Math.max(now, points[points.length - 1]?.time ?? 0), use === '1' ? 48 : 84) : []
    const daily = (closes ?? []).filter(([t]) => use === 'all' || t >= now - 31 * DAY).map(([opened, value]) => ({ time: opened + DAY, value, label: new Date(opened * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) }))
    if (!latest || !daily.length) return daily
    const at = Date.parse(latest.at) / 1000
    const closed = daily.filter((d) => d.time <= at) // today has not closed yet: the newest live price takes its place
    return closed.length > daily.length - 2 ? [...closed, { time: at, value: latest.price, label: 'Now' }] : daily
  }, [use, points, now, closes, latest?.price, latest?.at])
  if (!samples.length) return (use === '1' || use === '7') ? <Skeleton h={330} /> : <Empty title="No price history yet"><p>It appears after the data job has collected it.</p></Empty>
  return (
    <>
      <Ribbon label={`${asset.name} price`} samples={samples} format={usd} scale={plainScale} unit={`for one ${asset.symbol} token`} />
      <Ranges value={use} onChange={setRange} options={live ? ['1', '7', '30', 'all'] : ['30', 'all']} />
      <p className="hint">{use === '1' || use === '7' ? <>Prices published by Chainlink on Robinhood Chain. A new one appears here within seconds.</>
        : <>Daily closing prices from <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">GeckoTerminal</a>, then the latest price.</>}</p>
    </>
  )
}

/** Dollars traded in each hour or day. */
export function VolumeChart({ rows, label, usdOf, height }: { rows: Row[]; label: string; usdOf: (market: number) => { decimals: number; usd: number } | undefined; height?: number }) {
  const now = Math.floor(useNow() / 60) * 60
  const { step, samples } = useMemo(() => totals(rows.flatMap((r) => {
    const m = r.type === 'trade' && usdOf(r.id)
    return m && r.type === 'trade' ? [{ time: r.time, value: (Number(r.backing) / 10 ** m.decimals) * (r.usdPrice || m.usd) }] : []
  }), now), [rows, now, usdOf])
  const each = step === 3600 ? 'hour' : step === DAY ? 'day' : lasted(step)
  return <Ribbon label={label} samples={samples} format={usd} scale={plainScale} from="zero" change="none" height={height} unit={(_, last) => (last ? `in the latest ${each}, so far` : `in this ${each}`)} />
}

/** One wallet's profit and loss over time. `today` is the figure shown on the page. */
export function ProfitChart({ history, account, usdOf, today }: { history: Row[]; account: string; usdOf: (asset: number) => number; today: number }) {
  const now = Math.floor(useNow() / 60) * 60
  const [range, setRange] = useState<Range>('all')
  const points = useMemo(() => profitHistory(history, account, (id) => assetById(id)?.decimals ?? 18, usdOf), [history, account, usdOf])
  const options = rangesFor(now - (points[0]?.time ?? now))
  const use = options.includes(range) ? range : 'all'
  const samples = useMemo(() => {
    const s = sample(points, use === 'all' ? 0 : now - Number(use) * DAY, Math.max(now, points[points.length - 1]?.time ?? 0))
    if (s.length) s[s.length - 1] = { ...s[s.length - 1], value: today }
    return s
  }, [points, use, now, today])
  if (samples.length < 2) return null
  return <section className="card" aria-label="Performance"><Ribbon label="Profit and loss" samples={samples} format={signedUsd} scale={plainScale} change="dollars" unit="at today’s token prices" /><Ranges value={use} onChange={setRange} options={options} /></section>
}
