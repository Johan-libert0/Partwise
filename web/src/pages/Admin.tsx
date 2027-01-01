import { useState } from 'react'
import { contestAbi, hubAbi } from '../../../shared/abi.ts'
import { Button, Coin, Note, Skeleton } from '../components/ui.tsx'
import { assetById, D } from '../lib/config.ts'
import { useMarkets, useNow, useSettings } from '../lib/data.ts'
import { num, toNum, usd } from '../lib/format.ts'
import { pickRounds, pickTitle } from '../lib/picks.ts'
import { run } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'
import NotFound from './NotFound.tsx'

const hub = { address: D.hub, abi: hubAbi } as const
const usd8 = (s: string) => BigInt(Math.round(Number(s) * 100)) * 1_000_000n
const good = (s: string) => /^\d+(\.\d{1,2})?$/.test(s.trim())
export default function Admin() {
  const { address } = useWallet()
  const { data: s } = useSettings()
  if (!s) return <Skeleton h={400} />
  if (address?.toLowerCase() !== s.owner.toLowerCase()) return <NotFound />
  return (
    <>
      <header className="head"><div><h1>Owner settings</h1><p>Only the owner’s wallet can see and use this page. None of these controls can move users’ money or stop withdrawals.</p></div></header>
      <div className="sections">
        <Limits key={`${s.walletCap}${s.totalCap}${s.minTrade}`} s={s} />
        <Fee key={s.feeBps} bps={s.feeBps} />
        <section className="card"><h2>New deposits</h2><p className="muted">{s.paused ? 'New deposits are stopped. Withdrawals still work.' : 'New deposits are open.'}</p><div><Button type="button" className="btn" onClick={() => run(s.paused ? 'Open deposits' : 'Stop deposits', [{ label: 'Save', call: { ...hub, functionName: 'setDepositsPaused', args: [!s.paused] } }], 'Saved.')}>{s.paused ? 'Open deposits' : 'Stop deposits'}</Button></div></section>
        <NewContest />
        <NewPick />
      </div>
      <section className="card"><h2>Tokens</h2>
        <ul className="list">{s.assets.map((x) => { const a = assetById(x.id)!; return <li key={x.id} className="row wrap"><Coin asset={a} /><div className="grow"><h3>{a.name}</h3><p className="muted small">{num(toNum(x.held, a.decimals), 6)} held, reference price {usd(x.usd)}</p></div><Button type="button" className="btn small" onClick={async () => {
          const now = await import('../lib/config.ts').then(({ pub }) => pub.readContract({ ...hub, functionName: 'getAsset', args: [BigInt(x.id)] }))
          await run(`${x.enabled ? 'Close' : 'Open'} ${a.symbol}`, [{ label: 'Save', call: { ...hub, functionName: 'updateAsset', args: [BigInt(x.id), !x.enabled, now.feed, now.price] } }], 'Saved.')
        }}>{x.enabled ? 'Close deposits' : 'Open deposits'}</Button></li> })}</ul>
      </section>
    </>
  )
}
function Limits({ s }: { s: { walletCap: number; totalCap: number; minTrade: number } }) {
  const [w, setW] = useState(String(s.walletCap))
  const [t, setT] = useState(String(s.totalCap))
  const ok = good(w) && good(t)
  return (
    <section className="card"><h2>Deposit limits</h2>
      <div className="field"><label htmlFor="a-w">One wallet, in dollars</label><input id="a-w" className="input" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} /></div>
      <div className="field"><label htmlFor="a-t">Everyone together, in dollars</label><input id="a-t" className="input" inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} /></div>
      <Note>The total limit is the most that could be lost if the contracts have a fault. Keep it low until they are audited.</Note>
      <div><Button type="button" className="btn main-action" disabled={!ok} onClick={() => run('Change limits', [{ label: 'Save', call: { ...hub, functionName: 'setLimits', args: [usd8(w), usd8(t), BigInt(Math.round(s.minTrade * 1e8))] } }], 'Saved.')}>Save limits</Button></div>
    </section>
  )
}
function Fee({ bps }: { bps: number }) {
  const [f, setF] = useState(String(bps / 100))
  const ok = good(f) && Number(f) <= 1
  return (
    <section className="card"><h2>Trading fee</h2>
      <div className="field"><label htmlFor="a-f">Percent, up to 1</label><input id="a-f" className="input" inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} />{!ok && <p className="bad">Use a number from 0 to 1.</p>}</div>
      <p className="hint">All of it goes to the users who fund markets.</p>
      <div><Button type="button" className="btn main-action" disabled={!ok} onClick={() => run('Change fee', [{ label: 'Save', call: { ...hub, functionName: 'setFee', args: [Math.round(Number(f) * 100)] } }], 'Saved.')}>Save fee</Button></div>
    </section>
  )
}
function NewContest() {
  const now = useNow()
  const [title, setTitle] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [a, b] = [Date.parse(start) / 1000, Date.parse(end) / 1000]
  const error = !start || !end ? null : a <= now ? 'The start must be in the future.' : b <= a ? 'The end must be after the start.' : null
  return (
    <section className="card"><h2>New contest</h2>
      <div className="field"><label htmlFor="a-n">Name</label><input id="a-n" className="input" maxLength={48} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="row wrap"><div className="field grow"><label htmlFor="a-s">Starts</label><input id="a-s" className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div><div className="field grow"><label htmlFor="a-e">Ends</label><input id="a-e" className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div></div>
      {error ? <p className="bad">{error}</p> : <p className="hint">Your local time. Entry closes when trading starts.</p>}
      <div><Button type="button" className="btn main-action" disabled={!title.trim() || !start || !end || !!error} onClick={() => run('Create contest', [{ label: 'Create', call: { address: D.contest, abi: contestAbi, functionName: 'createRound', args: [title.trim(), BigInt(a), BigInt(a), BigInt(b)] } }], 'The contest is open for entry.')}>Create contest</Button></div>
    </section>
  )
}
function NewPick() {
  const now = useNow()
  const { markets, history } = useMarkets()
  const [id, setId] = useState('')
  const [close, setClose] = useState('')
  const [end, setEnd] = useState('')
  const [a, b] = [Date.parse(close) / 1000, Date.parse(end) / 1000]
  const m = markets?.find((x) => String(x.id) === id)
  // If the wallet stopped halfway, the same choices continue with the parts that are still missing.
  const has = m && pickRounds(history ?? []).find((p) => p.market === m.id && p.closes === a && p.ends === b)?.rounds
  const left = m?.parts.filter((p) => !has?.has(p.index)) ?? []
  const error = !close || !end ? null : a <= now ? 'Picks must close in the future.' : b <= a ? 'The end must be after picks close.' : m && !left.length ? 'This contest already exists.' : null
  return (
    <section className="card"><h2>New earnings-week contest</h2>
      <div className="field"><label htmlFor="a-pm">Market</label><select id="a-pm" className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose a market</option>{markets?.map((x) => <option key={x.id} value={x.id}>{x.asset.name}: {x.title}</option>)}</select></div>
      <div className="row wrap"><div className="field grow"><label htmlFor="a-pc">Picks close</label><input id="a-pc" className="input" type="datetime-local" value={close} onChange={(e) => setClose(e.target.value)} /></div><div className="field grow"><label htmlFor="a-pe">Contest ends</label><input id="a-pe" className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div></div>
      {error ? <p className="bad">{error}</p> : <p className="hint">Your local time. Let picks close before the company’s results come out. {m ? `Your wallet asks ${left.length} ${left.length === 1 ? 'time' : 'times'}, once for each part. The contest appears after the last one.` : 'Your wallet asks once for each part.'}</p>}
      <div><Button type="button" className="btn main-action" disabled={!m || !close || !end || !!error} onClick={() => run('Create earnings-week contest', left.map((p) => ({ label: p.name, call: { address: D.contest, abi: contestAbi, functionName: 'createRound', args: [pickTitle(m!.id, p.index), BigInt(a), BigInt(a), BigInt(b)] } })), 'The contest is open for picks.')}>Create this contest</Button></div>
    </section>
  )
}
