import { Link } from 'react-router'
import type { LivePrice, Market } from '../lib/data.ts'
import { pct, usd } from '../lib/format.ts'
import { Blocks, Change, Coin, Swatch } from './ui.tsx'

/** One market as a row of the list. */
export function MarketRow({ m, live }: { m: Market; live?: LivePrice }) {
  return (
    <Link to={`/market/${m.id}`} className="market" viewTransition>
      <div className="row"><Coin asset={m.asset} /><div className="grow"><h2>{m.title}</h2><p className="muted small">{m.asset.name}, {usd(m.assetUsd)}{live?.change24h != null && <> <Change value={live.change24h / 100} /></>}</p><p className="hint">{usd(m.valueUsd)} held · {usd(m.volume24h)} traded in 24 h</p></div></div>
      <div className="stack"><Blocks shares={m.parts.map((p) => p.share)} size="low" enter />
      <ul className="legend">{m.parts.slice(0, 6).map((p) => <li key={p.index}><Swatch i={p.index} /><span className="clip">{p.symbol}</span><span className="val">{pct(p.share)}</span></li>)}{m.parts.length > 6 && <li className="muted">and {m.parts.length - 6} more</li>}</ul></div>
    </Link>
  )
}
export function Movers({ markets }: { markets: Market[] }) {
  const movers = markets.flatMap((m) => m.parts.map((p) => ({ m, p }))).filter((x) => x.p.change24h !== null && Math.abs(x.p.change24h) >= 0.0001).sort((a, b) => Math.abs(b.p.change24h!) - Math.abs(a.p.change24h!)).slice(0, 5)
  if (!movers.length) return null
  return (
    <section className="card"><h2>Biggest moves in 24 hours</h2>
      <ul className="list">{movers.map(({ m, p }) => <li key={p.address}><Link to={`/market/${m.id}?part=${p.index}`} viewTransition className="row" style={{ color: 'inherit', textDecoration: 'none' }}><Swatch i={p.index} /><span className="grow clip"><span className="strong">{p.name}</span> <span className="muted">in {m.title}</span></span><span className="hide-small">{usd(p.usd)}</span><Change value={p.change24h} /></Link></li>)}</ul>
      <p className="hint">Change in each part’s share of its token.</p>
    </section>
  )
}
