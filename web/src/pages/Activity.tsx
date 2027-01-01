import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { VolumeChart } from '../components/Ribbon.tsx'
import { Button, Empty, LinkButton, Problem, Skeleton, Swatch, Tabs } from '../components/ui.tsx'
import { assetById, explorer } from '../lib/config.ts'
import { useMarkets, type Market } from '../lib/data.ts'
import { ago, num, short, toNum, usd } from '../lib/format.ts'
import type { Row } from '../lib/history.ts'
import { useWallet } from '../lib/wallet.ts'

type Line = { key: string; what: string; part?: number; where?: Market; amount: string; worth: number | null; who: string; time: number; tx: string }
function describe(r: Row, markets: Market[]): Line | null {
  if (r.type === 'sync' || r.type === 'round' || r.type === 'collected' || r.type === 'entered') return null
  const base = { key: `${r.order}`, time: r.time * 1000, tx: r.tx }
  if (r.type === 'queued') {
    const a = assetById(r.asset)!
    return { ...base, what: 'Withdrawal held', amount: `${num(toNum(r.amount, a.decimals), 6)} ${a.symbol}`, worth: null, who: r.account }
  }
  const m = markets.find((x) => x.id === r.id)
  if (!m) return null
  const a = m.asset
  const tokens = (x: bigint) => `${num(toNum(x, a.decimals), 6)} ${a.symbol}`
  const worth = (x: bigint) => toNum(x, a.decimals) * m.assetUsd
  switch (r.type) {
    case 'market': return { ...base, what: 'Opened market', where: m, amount: '', worth: null, who: r.creator }
    case 'trade': return { ...base, what: `${r.isBuy ? 'Bought' : 'Sold'} ${m.parts[r.part].name}`, part: r.part, where: m, amount: `${num(toNum(r.parts, 18))} ${m.parts[r.part].symbol}`, worth: toNum(r.backing, a.decimals) * (r.usdPrice || m.assetUsd), who: r.account }
    case 'sets': return { ...base, what: r.made ? `Split ${a.symbol}` : `Joined parts`, where: m, amount: tokens(r.backing), worth: worth(r.backing), who: r.account }
    case 'liquidity': return { ...base, what: r.added ? 'Funded market' : r.shares > 0n ? 'Removed funds' : 'Collected fees', where: m, amount: tokens(r.backing + r.fees), worth: worth(r.backing + r.fees), who: r.account }
  }
}
export function ActivityTable({ rows, markets, limit, hideMarket }: { rows: Row[]; markets: Market[]; limit: number; hideMarket?: boolean }) {
  const lines = [...rows].reverse().map((r) => describe(r, markets)).filter((x) => x !== null)
  const [n, setN] = useState(limit)
  if (!lines.length) return <p className="muted">Nothing here yet.</p>
  return (
    <>
      <div className="table-wrap"><table>
        <thead><tr><th>What</th>{!hideMarket && <th className="hide-small">Market</th>}<th className="n">Amount</th><th className="n">Value</th><th className="hide-small">Wallet</th><th className="n">When</th></tr></thead>
        <tbody>{lines.slice(0, n).map((l) => {
          const tx = explorer(`tx/${l.tx}`)
          return <tr key={l.key}><td className="strong"><span className="row" style={{ gap: 8 }}>{l.part !== undefined && <Swatch i={l.part} />}{l.what}</span></td>{!hideMarket && <td className="hide-small">{l.where && <Link to={`/market/${l.where.id}`} viewTransition>{l.where.title}</Link>}</td>}<td className="n">{l.amount || '–'}</td><td className="n">{l.worth === null ? '–' : usd(l.worth)}</td><td className="hide-small">{short(l.who)}</td><td className="n" style={{ whiteSpace: 'nowrap' }}>{tx ? <a href={tx} target="_blank" rel="noreferrer">{ago(l.time)}</a> : ago(l.time)}</td></tr>
        })}</tbody>
      </table></div>
      {lines.length > n && <Button type="button" className="btn" onClick={() => setN(n + 25)}>Show more</Button>}
    </>
  )
}
/** Looks up what a market's trades are worth. */
export const useMarketUsd = (markets: Market[] | undefined) =>
  useCallback((id: number) => { const m = markets?.find((x) => x.id === id); return m && { decimals: m.asset.decimals, usd: m.assetUsd } }, [markets])
export default function Activity() {
  const { markets, history, error, loading } = useMarkets()
  const { address } = useWallet()
  const [who, setWho] = useState<'all' | 'mine'>('all')
  const rows = useMemo(() => (history ?? []).filter((r) => who === 'all' || ('account' in r && r.account.toLowerCase() === address?.toLowerCase()) || (r.type === 'market' && r.creator.toLowerCase() === address?.toLowerCase())), [history, who, address])
  const usdOf = useMarketUsd(markets)
  return (
    <>
      <header className="head"><div><h1>Activity</h1><p>Every deposit, trade and withdrawal, read directly from the public network.</p></div>{address && <Tabs label="Whose activity" value={who} onChange={setWho} options={[{ id: 'all', name: 'Everyone' }, { id: 'mine', name: 'Only me' }]} />}</header>
      <Problem error={error} />
      {!loading && rows.some((r) => r.type === 'trade') && <section className="card" aria-label="Trading over time"><VolumeChart rows={rows} label={who === 'mine' ? 'Traded by you' : 'Traded by everyone'} usdOf={usdOf} /></section>}
      {loading ? <Skeleton h={360} /> : <section className="card">{rows.length ? <ActivityTable key={who} rows={rows} markets={markets!} limit={25} /> : <Empty title="No activity yet"><p>{who === 'mine' ? 'Your trades and deposits will appear here.' : 'The first trade will appear here.'}</p><LinkButton className="btn main-action" to="/markets" viewTransition>See markets</LinkButton></Empty>}</section>}
    </>
  )
}
