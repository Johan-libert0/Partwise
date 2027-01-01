import { useState } from 'react'
import { MarketRow, Movers } from '../components/MarketCard.tsx'
import { Button, Change, Empty, LinkButton, Problem, Skeleton, Tabs } from '../components/ui.tsx'
import { assets, IS_TEST } from '../lib/config.ts'
import { useMarkets, useMood, usePrices } from '../lib/data.ts'
import { ago, usd } from '../lib/format.ts'

export default function Markets() {
  const { markets, settings, error, loading } = useMarkets()
  const prices = usePrices()
  const mood = useMood()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<'all' | 'stock' | 'crypto'>('all')
  const [sort, setSort] = useState<'value' | 'volume' | 'new'>('value')
  const find = text.trim().toLowerCase()
  const shown = (markets ?? [])
    .filter((m) => kind === 'all' || m.asset.kind === kind)
    .filter((m) => !find || [m.title, m.asset.name, m.asset.symbol, ...m.parts.flatMap((p) => [p.name, p.symbol])].some((x) => x.toLowerCase().includes(find)))
    .sort((a, b) => (sort === 'value' ? b.valueUsd - a.valueUsd : sort === 'volume' ? b.volume24h - a.volume24h : b.id - a.id))
  return (
    <>
      <header className="head">
        <div><h1>Markets</h1><p>Each market divides one token into parts. Choose one to trade, split or fund.</p></div>
        <LinkButton className="btn main-action" to="/create" viewTransition>Create market</LinkButton>
      </header>
      <Problem error={error} />
      <section className="card" aria-label="Platform figures">
        <dl className="facts">
          <div><dt>Money held</dt><dd>{settings ? usd(settings.totalUsd) : '–'}<small>{settings ? `limit ${usd(settings.totalCap)}` : ''}{IS_TEST ? ', test money' : ''}</small></dd></div>
          <div><dt>Markets</dt><dd>{markets?.length ?? '–'}</dd></div>
          <div><dt>Traded in 24 hours</dt><dd>{markets ? usd(markets.reduce((s, m) => s + m.volume24h, 0)) : '–'}</dd></div>
          {mood.data && <div><dt>Crypto market mood</dt><dd>{mood.data.data.value} of 100<small>{mood.data.data.label}. Source: <a href="https://alternative.me/crypto/fear-and-greed-index/" target="_blank" rel="noreferrer">alternative.me</a></small></dd></div>}
        </dl>
      </section>
      <section className="stack" style={{ gap: 18 }} aria-label="Markets">
        <div className="row wrap">
          <input className="input grow" style={{ minWidth: 200 }} type="search" placeholder="Search markets and parts" aria-label="Search markets and parts" value={text} onChange={(e) => setText(e.target.value)} />
          <Tabs label="Kind of asset" value={kind} onChange={setKind} options={[{ id: 'all', name: 'All' }, { id: 'stock', name: 'Stocks' }, { id: 'crypto', name: 'Crypto' }]} />
          <select className="input" style={{ width: 'auto' }} aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="value">Largest first</option><option value="volume">Most traded</option><option value="new">Newest first</option></select>
        </div>
        {loading ? <div className="markets"><Skeleton h={90} /><Skeleton h={90} /><Skeleton h={90} /></div> : shown.length === 0 ? (
          <div className="card"><Empty title={markets!.length ? 'No market matches' : 'No markets yet'}><p>{markets!.length ? 'Try another word, or show all markets.' : 'Anyone can open the first one.'}</p>{markets!.length ? <Button type="button" className="btn" onClick={() => { setText(''); setKind('all') }}>Show all markets</Button> : <LinkButton className="btn main-action" to="/create" viewTransition>Create market</LinkButton>}</Empty></div>
        ) : (
          <div className="markets">
            {shown.map((m) => <MarketRow key={m.id} m={m} live={prices.data?.assets[m.asset.key]} />)}
          </div>
        )}
      </section>
      <Movers markets={markets ?? []} />
      {prices.data && (
        <section className="card"><h2>Real prices</h2>
          <ul className="prices">{assets.map((a) => { const x = prices.data!.assets[a.key]; return x && <li key={a.key} className="row"><span className="grow clip">{a.name} <span className="muted">{a.symbol}</span></span><span className="strong">{usd(x.price)}</span><Change value={x.change24h == null ? null : x.change24h / 100} /></li> })}</ul>
          <p className="hint">Prices from Chainlink and Robinhood, newest {ago(Math.max(...Object.values(prices.data.assets).map((x) => Date.parse(x.at))))}. 24-hour changes from DexScreener, {ago(Date.parse(prices.data.at))}.</p>
        </section>
      )}
    </>
  )
}
