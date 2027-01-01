import { useCallback, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { PriceChart, ShareChart, VolumeChart } from '../components/Ribbon.tsx'
import { FundPanel, SetsPanel, TradePanel } from '../components/Trade.tsx'
import { Blocks, Change, Coin, Empty, LinkButton, Note, Problem, Skeleton, Swatch, Tabs } from '../components/ui.tsx'
import { NewsList } from './News.tsx'
import { ActivityTable } from './Activity.tsx'
import { shareHistory } from '../lib/book.ts'
import { explorer } from '../lib/config.ts'
import { useAssetHistory, useFigures, useLaunches, useMarkets, useMine, useMultipliers, useNews, usePrices, useRisk } from '../lib/data.ts'
import { ago, date, dateTime, num, pct, short, toNum, usd } from '../lib/format.ts'
import { answers } from '../lib/worth.ts'
import { useWallet } from '../lib/wallet.ts'

export default function MarketPage() {
  const id = Number(useParams().id)
  const [query, setQuery] = useSearchParams()
  const { markets, settings, history, error, loading } = useMarkets()
  const { address } = useWallet()
  const { data: mine } = useMine(address, markets)
  const [panel, setPanel] = useState<'trade' | 'sets' | 'fund'>('trade')
  const [view, setView] = useState<'part' | 'asset' | 'volume'>('part')
  const m = markets?.find((x) => x.id === id)
  const part = Math.min(Math.max(0, Number(query.get('part')) || 0), (m?.parts.length ?? 1) - 1)
  const setPart = (i: number) => setQuery({ part: String(i) }, { replace: true, preventScrollReset: true })
  const points = useMemo(() => (m && history ? shareHistory(history, m.id, part, m.weights) : []), [history, m?.id, part]) // eslint-disable-line
  const rows = useMemo(() => (history ?? []).filter((r) => 'id' in r && r.id === id), [history, id])
  const usdOf = useCallback(() => m && { decimals: m.asset.decimals, usd: m.assetUsd }, [m?.asset, m?.assetUsd]) // eslint-disable-line
  const prices = usePrices()
  const past = useAssetHistory()
  const news = useNews()
  if (loading || (!m && history?.some((r) => r.type === 'market' && r.id === id))) return <><Problem error={error} /><Skeleton h={90} /><div className="two"><Skeleton h={460} /><Skeleton h={460} /></div></>
  if (!m) return <div className="card"><Empty page title="This market does not exist"><p>The address may be mistyped.</p><LinkButton className="btn main-action" to="/markets" viewTransition>See all markets</LinkButton></Empty></div>
  const live = prices.data?.assets[m.asset.key]
  const closes = past.data?.assets[m.asset.key]
  const items = news.data?.items.filter((n) => n.assets.includes(m.asset.key)).slice(0, 5)
  const creator = explorer(`address/${m.creator}`)
  return (
    <>
      <header className="row wrap"><Coin asset={m.asset} /><div className="grow"><h1>{m.title}</h1><p className="muted">One {m.asset.name} token ({m.asset.symbol}), split into {m.parts.length} parts. Now {usd(m.assetUsd)}{live?.change24h != null && <>, <Change value={live.change24h / 100} suffix="today" /></>}</p></div></header>
      <Problem error={error} />
      {live?.halted && <Note kind="warn">Trading in {m.asset.symbol} is halted on the stock market. Its reference price may be out of date.</Note>}
      <div className="two">
        <div className="stack" style={{ gap: 24 }}>
          <section className="card" aria-label="Parts">
            <Blocks shares={m.parts.map((p) => p.share)} names={m.parts.map((p) => p.symbol)} size="tall" focus={part} enter />
            <div className="table-wrap"><table>
              <thead><tr><th>Part</th><th className="n">Share</th><th className="n">Price</th><th className="n hide-small">24 h</th><th className="n hide-small">You hold</th></tr></thead>
              <tbody>{m.parts.map((p) => <tr key={p.index} data-on={p.index === part}><td><button type="button" className="pick" aria-pressed={p.index === part} onClick={() => setPart(p.index)}><Swatch i={p.index} /><span>{p.name} <span className="muted small">{p.symbol}</span></span></button></td><td className="n strong">{pct(p.share)}</td><td className="n">{usd(p.usd)}</td><td className="n hide-small"><Change value={p.change24h} /></td><td className="n hide-small">{address && mine ? num(toNum(mine.parts.get(p.address) ?? 0n, 18)) : '–'}</td></tr>)}</tbody>
            </table></div>
          </section>
          <section className="card" aria-label="Charts">
            <Tabs label="Chart" value={view} onChange={setView} options={[{ id: 'part', name: m.parts[part].name }, { id: 'asset', name: `${m.asset.name} price` }, { id: 'volume', name: 'Trading' }]} />
            {view === 'part' ? <><ShareChart key={part} points={points} name={m.parts[part].name} symbol={m.asset.symbol} />{answers(m) && <p><Link to={`/worth/${m.id}?part=${part}`} viewTransition>What is {m.parts[part].name} worth?</Link></p>}</>
              : view === 'asset' ? <PriceChart asset={m.asset} closes={closes} latest={live} />
              : <VolumeChart rows={rows} label={`Traded in ${m.title}`} usdOf={usdOf} />}
          </section>
        </div>
        <aside className="card frame" aria-label="Trade this market">
          <Tabs label="Action" value={panel} onChange={setPanel} options={[{ id: 'trade', name: 'Trade' }, { id: 'sets', name: 'Full sets' }, { id: 'fund', name: 'Fund' }]} />
          {settings && (panel === 'trade' ? <TradePanel market={m} mine={mine} settings={settings} part={part} setPart={setPart} /> : panel === 'sets' ? <SetsPanel market={m} mine={mine} settings={settings} /> : <FundPanel market={m} mine={mine} settings={settings} />)}
        </aside>
      </div>
      <div className="sections">
        <section className="card"><h2>About this market</h2>
          {m.about && <p style={{ overflowWrap: 'anywhere' }}>{m.about}</p>}
          <dl className="lines">
            <div><dt>Parts per token</dt><dd>{num(m.partsPerToken)} of each</dd></div>
            <div><dt>Money held</dt><dd>{num(toNum(m.sets, m.asset.decimals), 6)} {m.asset.symbol} ({usd(m.valueUsd)})</dd></div>
            <div><dt>Trades</dt><dd>{m.trades}</dd></div>
            <div><dt>Opened</dt><dd>{date(m.createdAt * 1000)} by {creator ? <a href={creator} target="_blank" rel="noreferrer">{short(m.creator)}</a> : short(m.creator)}</dd></div>
          </dl>
          <p className="hint">The names and description were written by the person who opened this market. Parts are trading units, not legal claims on a company’s business.</p>
        </section>
        <Company asset={m.asset} />
      </div>
      <section className="card"><h2>Recent activity</h2><ActivityTable rows={rows} markets={markets!} limit={8} hideMarket /></section>
      {items && items.length > 0 && <section className="card"><div className="row between"><h2>{m.asset.name} news</h2><Link to={`/news?asset=${m.asset.key}`} viewTransition>All news</Link></div><NewsList items={items} /></section>}
    </>
  )
}

function Company({ asset }: { asset: NonNullable<ReturnType<typeof useMarkets>['markets']>[number]['asset'] }) {
  const figures = useFigures()
  const prices = usePrices()
  const risk = useRisk()
  const mult = useMultipliers()
  const launches = useLaunches()
  const live = prices.data?.assets[asset.key]
  const f = figures.data?.assets[asset.key]
  const r = risk.data?.assets.find((x) => x.key === asset.key)
  const d = mult.data?.get(asset.id)
  const next = asset.key === 'SPCX' ? launches.data?.data.filter((x) => Date.parse(x.at) > Date.now()).slice(0, 3) : undefined
  return (
    <section className="card"><h2>About {asset.name}</h2>
      <dl className="lines">
        {live && <><div><dt>Real price</dt><dd>{usd(live.price)} <span className="muted small">{live.source}, {ago(Date.parse(live.at))}</span></dd></div>
          {live.high && live.low && <div><dt>Today’s range</dt><dd>{usd(live.low)} to {usd(live.high)}</dd></div>}
          {live.volume && <div><dt>Shares traded today</dt><dd>{num(live.volume)}</dd></div>}</>}
        {f?.map((x) => <div key={x.label}><dt>{x.label}{x.period === 'balance' ? '' : `, ${x.period}`}</dt><dd>{usd(x.value)} <span className="muted small">to {date(Date.parse(x.ends))}</span></dd></div>)}
        {asset.kind === 'stock' && <div><dt>Shares behind one token</dt><dd>{d ? num(d.now, 6) : '1'}</dd></div>}
        {d && d.at * 1000 > Date.now() && <div><dt>Changes on {dateTime(d.at * 1000)}</dt><dd>to {num(d.next, 6)}</dd></div>}
        {r && <div><dt>Token code check</dt><dd>{r.codeUnchanged === false ? <span className="down">Changed since approval</span> : r.codeUnchanged ? 'Unchanged' : 'Not checked'}{r.published === false ? ', not published' : r.published ? ', published' : ''}</dd></div>}
      </dl>
      {next && next.length > 0 && <div className="stack"><h3>Next SpaceX launches</h3><ul className="stack small">{next.map((x) => <li key={x.name + x.at} className="row between"><span className="clip">{x.name.split('|').pop()!.trim()}</span><span className="muted" style={{ whiteSpace: 'nowrap' }}>{date(Date.parse(x.at))}</span></li>)}</ul></div>}
      <p className="hint">{asset.kind === 'stock' ? 'When a dividend is reinvested, each token stands for more shares, so every part gains equally. Company figures come from SEC filings.' : 'Prices come from Chainlink.'}{next ? <> Launches from <a href="https://thespacedevs.com" target="_blank" rel="noreferrer">The Space Devs</a>.</> : null}</p>
    </section>
  )
}
