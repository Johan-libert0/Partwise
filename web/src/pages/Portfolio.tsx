import { useCallback } from 'react'
import { Link } from 'react-router'
import { hubAbi } from '../../../shared/abi.ts'
import { AButton, Button, Coin, Countdown, Empty, LinkButton, Problem, Skeleton, Swatch } from '../components/ui.tsx'
import { ProfitChart } from '../components/Ribbon.tsx'
import { askToConnect } from '../components/Wallet.tsx'
import { poolValue } from '../lib/book.ts'
import { assets, D, explorer } from '../lib/config.ts'
import { REASONS, tickets, useBook, useMarkets, useMine, useNow } from '../lib/data.ts'
import { dateTime, num, signedUsd, toNum, usd } from '../lib/format.ts'
import { run } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'
import { balanceOf } from '../components/Trade.tsx'

export default function Portfolio() {
  const { address } = useWallet()
  const { markets, settings, history, error } = useMarkets()
  const { data: mine } = useMine(address, markets)
  const book = useBook()
  const now = useNow()
  const usdOf = useCallback((id: number) => settings?.assets.find((a) => a.id === id)?.usd ?? 0, [settings])
  if (!address) return <><header className="head"><h1>Portfolio</h1></header><div className="card"><Empty title="Connect a wallet to see your holdings"><p>Your parts, profit and withdrawals appear here. There is no sign-up form.</p><Button type="button" className="btn main-action" onClick={() => askToConnect()}>Connect wallet</Button></Empty></div></>
  if (!mine || !markets || !settings || !book) return <><header className="head"><h1>Portfolio</h1></header><Problem error={error} /><Skeleton h={130} /><Skeleton h={300} /></>
  const me = address.toLowerCase()
  const held = markets.flatMap((m) => m.parts.map((p) => {
    const n = toNum(mine.parts.get(p.address) ?? 0n, 18)
    const lot = book.lots.get(me)?.get(m.id)?.[p.index] ?? { parts: 0, cost: 0, realised: 0 }
    // Profit is counted only on parts whose cost is known. Parts sent from another wallet have none.
    const known = Math.min(n, lot.parts)
    const cost = lot.parts > 0 ? (lot.cost * known) / lot.parts : 0
    return { m, p, n, value: n * p.usd, open: (known * p.perToken - cost) * m.assetUsd, realised: lot.realised * m.assetUsd, received: n - known > n * 1e-6 }
  }))
  const rows = held.filter((x) => x.n > 1e-9).sort((a, b) => b.value - a.value)
  const pools = markets.map((m) => {
    const p = mine.pools.get(m.id) ?? { shares: 0n, fees: 0n } // a market opened a moment ago
    const rec = book.pools.get(me)?.get(m.id)
    const value = poolValue(p.shares, m.poolShares, m.reserves, m.weights, m.partsPerToken)
    const fees = toNum(p.fees, m.asset.decimals)
    return { m, p, value: value * m.assetUsd, fees: fees * m.assetUsd, gain: ((rec?.earned ?? 0) + value + fees - (rec?.cost ?? 0)) * m.assetUsd }
  })
  const funded = pools.filter((x) => x.p.shares > 0n || x.p.fees > 0n)
  const queue = tickets(history, address).filter((t) => !t.paid)
  const queued = queue.reduce((s, t) => s + toNum(t.amount, t.asset.decimals) * (settings.assets.find((a) => a.id === t.asset.id)?.usd ?? 0), 0)
  const partsValue = rows.reduce((s, r) => s + r.value, 0)
  const poolsValue = funded.reduce((s, r) => s + r.value + r.fees, 0)
  const total = partsValue + poolsValue + queued
  const profit = held.reduce((s, r) => s + r.open + r.realised, 0) + pools.reduce((s, r) => s + r.gain, 0)
  const wallet = assets.map((a) => ({ a, n: toNum(balanceOf(mine, a), a.decimals), usd: settings.assets.find((x) => x.id === a.id)?.usd ?? 0 })).filter((x) => x.n > 0)
  return (
    <>
      <header className="head"><div><h1>Portfolio</h1></div>{explorer(`address/${address}`) && <AButton className="btn" href={explorer(`address/${address}`)!} target="_blank" rel="noreferrer">View wallet on explorer</AButton>}</header>
      <Problem error={error} />
      <section className="card" aria-label="Summary"><dl className="facts">
        <div><dt>Invested here</dt><dd>{usd(total)}</dd></div>
        <div><dt>Profit and loss</dt><dd className={profit > 0.005 ? 'up' : profit < -0.005 ? 'down' : ''}>{signedUsd(profit)}</dd></div>
        <div><dt>In parts</dt><dd>{usd(partsValue)}</dd></div>
        <div><dt>Funding markets</dt><dd>{usd(poolsValue)}</dd></div>
        <div><dt>Deposit limit used</dt><dd>{usd(mine.walletUsd)}<small>of {usd(settings.walletCap)}</small></dd></div>
      </dl></section>
      <ProfitChart history={history!} account={address} usdOf={usdOf} today={profit} />
      {queue.length > 0 && (
        <section className="card"><h2>Withdrawals on hold</h2><p className="muted">These are safe and will be paid in full. The hold ends by itself.</p>
          <ul className="list">{queue.map((t) => {
            const ready = now >= t.readyAt
            const why = REASONS[t.reason]
            return <li key={t.id} className="row wrap" style={{ alignItems: 'start' }}><Coin asset={t.asset} /><div className="grow" style={{ minWidth: 220 }}><h3>{num(toNum(t.amount, t.asset.decimals), 6)} {t.asset.symbol}</h3><p className="small"><span className="strong">{why.title}.</span> <span className="muted">{why.text}</span></p><p className="small muted">{ready ? 'Ready to collect.' : <>Ready {dateTime(t.readyAt * 1000)}, in <Countdown to={t.readyAt} />.</>}</p></div>
              <Button type="button" className={`btn ${ready ? 'main-action' : ''}`} disabled={!ready} onClick={() => run('Collect withdrawal', [{ label: 'Collect', call: { address: D.hub, abi: hubAbi, functionName: 'collect', args: [BigInt(t.id)] } }], `${t.asset.symbol} is in your wallet.`)}>{ready ? 'Collect' : 'On hold'}</Button></li>
          })}</ul>
        </section>
      )}
      <section className="card"><h2>Your parts</h2>
        {rows.length === 0 ? <Empty title="You hold no parts yet"><p>Buy a single part, or split a token into a full set.</p><LinkButton className="btn main-action" to="/markets" viewTransition>See markets</LinkButton></Empty> : (
          <>
            <div className="table-wrap"><table><thead><tr><th>Part</th><th className="n">You hold</th><th className="n">Value</th><th className="n hide-small">Open profit</th><th className="n hide-small">Taken profit</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.p.address}><td><Link to={`/market/${r.m.id}?part=${r.p.index}`} viewTransition className="row" style={{ color: 'inherit', textDecoration: 'none', gap: 10 }}><Swatch i={r.p.index} /><span><span className="strong">{r.p.name}</span><br /><span className="muted small">{r.m.title}</span></span></Link></td><td className="n">{num(r.n)} {r.p.symbol}</td><td className="n strong">{usd(r.value)}</td><td className={`n hide-small ${r.open > 0.005 ? 'up' : r.open < -0.005 ? 'down' : ''}`}>{signedUsd(r.open)}</td><td className={`n hide-small ${r.realised > 0.005 ? 'up' : r.realised < -0.005 ? 'down' : ''}`}>{signedUsd(r.realised)}</td></tr>)}</tbody></table></div>
            {rows.some((r) => r.received) && <p className="hint">Some parts were sent to you from another wallet. Their cost is unknown, so they are left out of profit.</p>}
          </>
        )}
      </section>
      {funded.length > 0 && (
        <section className="card"><h2>Markets you fund</h2><div className="table-wrap"><table><thead><tr><th>Market</th><th className="n">Value</th><th className="n">Fees to collect</th><th className="n hide-small">Total gain</th></tr></thead>
          <tbody>{funded.map((x) => <tr key={x.m.id}><td className="strong"><Link to={`/market/${x.m.id}`} viewTransition>{x.m.title}</Link></td><td className="n">{usd(x.value)}</td><td className="n">{usd(x.fees)}</td><td className={`n hide-small ${x.gain > 0.005 ? 'up' : x.gain < -0.005 ? 'down' : ''}`}>{signedUsd(x.gain)}</td></tr>)}</tbody></table></div></section>
      )}
      <section className="card"><h2>In your wallet</h2>
        {wallet.length === 0 ? <p className="muted">No tokens to deposit yet. {D.desk ? <Link to="/test-money" viewTransition>Get test money</Link> : <Link to="/help" viewTransition>How to add money</Link>}</p> : (
          <ul className="legend" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>{wallet.map(({ a, n, usd: u }) => <li key={a.key}><Coin asset={a} size="s" /><span className="clip">{num(n)} {a.symbol}</span><span className="val">{usd(n * u)}</span></li>)}{mine.dollars > 0n && <li><span className="coin" data-size="s" aria-hidden="true">USD</span><span className="clip">Test dollars</span><span className="val">{usd(toNum(mine.dollars, 6))}</span></li>}</ul>
        )}
      </section>
      <p className="hint">Profit is worked out from your trades on the public network at today’s token price. It does not include network fees.</p>
    </>
  )
}
