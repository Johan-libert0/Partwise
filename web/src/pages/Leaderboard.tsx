import { useMemo } from 'react'
import { Empty, LinkButton, Problem, Skeleton } from '../components/ui.tsx'
import { poolValue, type Rank } from '../lib/book.ts'
import { explorer } from '../lib/config.ts'
import { useBook, useMarkets } from '../lib/data.ts'
import { short, signedUsd, usd } from '../lib/format.ts'
import { useWallet } from '../lib/wallet.ts'

export function RankTable({ rows, me }: { rows: Rank[]; me: string | null }) {
  return (
    <div className="table-wrap"><table><thead><tr><th>Place</th><th>Wallet</th><th className="n">Profit</th><th className="n">Traded</th><th className="n hide-small">Trades</th></tr></thead>
      <tbody>{rows.map((r, i) => {
        const link = explorer(`address/${r.account}`)
        const mine = me?.toLowerCase() === r.account.toLowerCase()
        return <tr key={r.account} data-on={mine}><td className="strong">{i + 1}</td><td>{link ? <a href={link} target="_blank" rel="noreferrer">{short(r.account)}</a> : short(r.account)}{mine && <> <span className="tag">You</span></>}</td><td className={`n strong ${r.profit > 0.005 ? 'up' : r.profit < -0.005 ? 'down' : ''}`}>{signedUsd(r.profit)}</td><td className="n">{usd(r.volume)}</td><td className="n hide-small">{r.trades}</td></tr>
      })}</tbody></table></div>
  )
}
export default function Leaderboard() {
  const { markets, history, error, loading } = useMarkets()
  const book = useBook()
  const { address } = useWallet()
  const ranks = useMemo(() => {
    if (!markets || !book) return []
    const out = new Map<string, Rank>()
    const at = (a: string) => out.get(a) ?? out.set(a, { account: a, profit: 0, volume: book.volume.get(a) ?? 0, trades: 0 }).get(a)!
    for (const [a, ms] of book.lots) for (const [id, lots] of ms) {
      const m = markets.find((x) => x.id === id)
      if (m) lots.forEach((l, i) => (at(a).profit += (l.realised + l.parts * m.parts[i].perToken - l.cost) * m.assetUsd))
    }
    for (const [a, ms] of book.pools) for (const [id, p] of ms) {
      const m = markets.find((x) => x.id === id)
      if (m) at(a).profit += (p.earned + poolValue(p.shares, m.poolShares, m.reserves, m.weights, m.partsPerToken) - p.cost) * m.assetUsd
    }
    for (const r of history ?? []) if (r.type === 'trade') at(r.account.toLowerCase()).trades++
    return [...out.values()].sort((a, b) => b.profit - a.profit || b.volume - a.volume)
  }, [markets, book, history])
  return (
    <>
      <header className="head"><div><h1>Leaderboard</h1><p>Total profit from trading and funding markets, worked out from public records.</p></div></header>
      <Problem error={error} />
      {loading ? <Skeleton h={320} /> : <section className="card">{ranks.length ? <RankTable rows={ranks.slice(0, 100)} me={address} /> : <Empty title="Nobody has traded yet"><p>The first trade puts someone on this list.</p><LinkButton className="btn main-action" to="/markets" viewTransition>See markets</LinkButton></Empty>}<p className="hint">Uncollected trading fees are not included. Parts moved between wallets stay with the wallet that bought them.</p></section>}
    </>
  )
}
