import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { parseEventLogs } from 'viem'
import { hubAbi } from '../../../shared/abi.ts'
import { AmountInput, Blocks, Button, Icon, Note, Skeleton, Swatch } from '../components/ui.tsx'
import { StockCheck, useStockCheck } from '../components/StockCheck.tsx'
import { closedReason, limitError, payWith, spendable } from '../components/Trade.tsx'
import { askToConnect } from '../components/Wallet.tsx'
import { assets, D, pub } from '../lib/config.ts'
import { useMarkets, useMine, useNow } from '../lib/data.ts'
import { num, plain, toNum, toUnits, usd } from '../lib/format.ts'
import { run } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'

type Draft = { key: number; name: string; symbol: string; weight: string }
const bytes = (s: string) => new TextEncoder().encode(s).length

export default function Create() {
  const { address } = useWallet()
  const { markets, settings } = useMarkets()
  const { data: mine } = useMine(address, markets)
  const now = useNow()
  const go = useNavigate()
  const next = useRef(3)
  const [assetId, setAssetId] = useState(assets[0].id)
  const [title, setTitle] = useState('')
  const [about, setAbout] = useState('')
  const [per, setPer] = useState('100')
  const [text, setText] = useState('')
  const [parts, setParts] = useState<Draft[]>([{ key: 1, name: '', symbol: '', weight: '50' }, { key: 2, name: '', symbol: '', weight: '50' }])
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const asset = assets.find((a) => a.id === assetId)!
  const unsure = useStockCheck(asset)
  if (!settings) return <Skeleton h={500} />
  const price = settings.assets.find((a) => a.id === assetId)?.usd ?? 0
  const weights = parts.map((p) => (/^\d+(\.\d{1,2})?$/.test(p.weight.trim()) ? Math.round(Number(p.weight) * 100) : 0))
  const sum = weights.reduce((a, b) => a + b, 0)
  const amount = toUnits(text, asset.decimals)
  const worth = amount ? toNum(amount, asset.decimals) * price : 0
  const funds = spendable(mine, asset)
  const edit = (key: number, x: Partial<Draft>) => setParts(parts.map((p) => (p.key === key ? { ...p, ...x } : p)))
  const even = (list: Draft[]) => {
    const base = Math.floor(10_000 / list.length)
    return list.map((p, i) => ({ ...p, weight: String((i === 0 ? 10_000 - base * (list.length - 1) : base) / 100) }))
  }
  const errors = {
    title: !title.trim() ? 'Give the market a name.' : bytes(title.trim()) > 48 ? 'Use 48 characters or fewer.' : null,
    about: bytes(about.trim()) > 280 ? 'Use 280 characters or fewer.' : null,
    per: !/^\d+$/.test(per) || Number(per) < 1 || Number(per) > 1_000_000 ? 'Use a whole number from 1 to 1,000,000.' : null,
    parts: parts.map((p, i) => (!p.name.trim() ? 'Add a name.' : bytes(p.name.trim()) > 32 ? 'This name is too long.' : !/^[A-Za-z0-9.-]{1,12}$/.test(p.symbol.trim()) ? 'The symbol needs 1 to 12 letters or numbers.' : parts.some((q, j) => j < i && q.symbol.trim().toUpperCase() === p.symbol.trim().toUpperCase()) ? 'This symbol is used twice.' : weights[i] < 10 ? 'The share must be at least 0.1%.' : null)),
    sum: sum !== 10_000 ? `The shares add up to ${sum / 100}%. They must add up to 100%.` : null,
    amount: !amount ? 'Enter the starting funds.' : worth < 1 ? 'Start with at least $1.' : address && mine && amount > funds ? `You have ${num(toNum(funds, asset.decimals), 6)} ${asset.symbol}.` : limitError(settings, mine, worth),
  }
  const ok = !errors.title && !errors.about && !errors.per && !errors.sum && !errors.amount && errors.parts.every((e) => !e)
  const closed = closedReason(settings, asset, now)
  const show = <T,>(e: T) => (tried ? e : null)
  async function submit() {
    setTried(true)
    if (!ok || !amount) return
    setBusy(true)
    const pay = payWith(asset, amount)
    const from = await pub.getBlockNumber({ cacheTime: 0 })
    const done = await run('Create market', [...pay.approve, {
      label: 'Create market',
      call: { address: D.hub, abi: hubAbi, functionName: 'createMarket', value: pay.value, args: [{ asset: BigInt(asset.id), partsPerToken: BigInt(per), weights: weights.map((w) => BigInt(w) * 10n ** 14n), names: parts.map((p) => p.name.trim()), symbols: parts.map((p) => p.symbol.trim().toUpperCase()), title: title.trim(), about: about.trim(), amount }] },
    }], 'Your market is open.')
    setBusy(false)
    if (!done) return
    const logs = await pub.getLogs({ address: D.hub, fromBlock: from }).catch(() => [])
    const mineLog = parseEventLogs({ abi: hubAbi, eventName: 'MarketCreated', logs }).filter((l) => l.args.creator.toLowerCase() === address!.toLowerCase()).pop()
    await go(mineLog ? `/market/${mineLog.args.id}` : '/', { viewTransition: true })
  }
  return (
    <>
      <header className="head"><div><h1>Create a market</h1><p>Choose a token, divide it into parts, and add the first funds. Names and shares cannot be changed later.</p></div></header>
      <div className="two">
        <form className="stack" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate>
          <section className="card"><h2>Token and name</h2>
            <div className="field"><label htmlFor="c-asset">Token to split</label><select id="c-asset" className="input" value={assetId} onChange={(e) => { setAssetId(Number(e.target.value)); setText('') }}>{assets.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.symbol}), {usd(settings.assets.find((x) => x.id === a.id)?.usd)}</option>)}</select></div>
            <div className="field"><label htmlFor="c-title">Market name</label><input id="c-title" className="input" value={title} maxLength={48} placeholder="For example: Tesla by business" onChange={(e) => setTitle(e.target.value)} aria-invalid={!!show(errors.title)} />{show(errors.title) && <p className="bad">{errors.title}</p>}</div>
            <div className="field"><label htmlFor="c-about">Description (optional)</label><textarea id="c-about" className="input" value={about} maxLength={280} onChange={(e) => setAbout(e.target.value)} />{show(errors.about) ? <p className="bad">{errors.about}</p> : <p className="hint">What each part stands for, in your own words.</p>}</div>
          </section>
          <section className="card">
            <div className="row between wrap"><h2>Parts</h2><Button type="button" className="btn small" onClick={() => setParts(even(parts))}>Make shares equal</Button></div>
            <ul className="list">{parts.map((p, i) => (
              <li key={p.key} className="stack">
                <div className="part-row">
                  <div className="field"><label htmlFor={`n${p.key}`}><Swatch i={i} /> Part {i + 1} name</label><input id={`n${p.key}`} className="input" value={p.name} maxLength={32} onChange={(e) => edit(p.key, { name: e.target.value })} /></div>
                  <div className="field"><label htmlFor={`s${p.key}`}>Symbol</label><input id={`s${p.key}`} className="input" value={p.symbol} maxLength={12} style={{ textTransform: 'uppercase' }} onChange={(e) => edit(p.key, { symbol: e.target.value })} /></div>
                  <div className="field"><label htmlFor={`w${p.key}`}>Share %</label><input id={`w${p.key}`} className="input" inputMode="decimal" value={p.weight} onChange={(e) => edit(p.key, { weight: e.target.value })} /></div>
                  <button type="button" className="icon-btn" disabled={parts.length <= 2} style={parts.length <= 2 ? { visibility: 'hidden' } : undefined} aria-label={`Remove part ${i + 1}`} onClick={() => setParts(parts.filter((x) => x.key !== p.key))}><Icon name="close" size={20} /></button>
                </div>
                {show(errors.parts[i]) && <p className="bad">{errors.parts[i]}</p>}
              </li>
            ))}</ul>
            {parts.length < 16 && <div><Button type="button" className="btn" onClick={() => setParts([...parts, { key: next.current++, name: '', symbol: '', weight: '0' }])}><Icon name="create" size={18} /> Add a part</Button></div>}
            {errors.sum && <p className={tried ? 'bad' : 'hint'}>{errors.sum}</p>}
          </section>
          <section className="card"><h2>Starting funds</h2>
            <AmountInput id="c-amount" label="Deposit" value={text} onChange={setText} unit={asset.symbol} error={text || tried ? errors.amount : null} max={address && mine ? { text: num(toNum(funds, asset.decimals)), value: plain(funds, asset.decimals) } : undefined} note={worth ? `Worth about ${usd(worth)}` : 'This money stays yours and earns trading fees, but its value can fall.'} />
            <div className="field"><label htmlFor="c-per">Parts per token</label><input id="c-per" className="input" inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} />{show(errors.per) ? <p className="bad">{errors.per}</p> : <p className="hint">Splitting one {asset.symbol} gives this many of each part. 100 suits most markets.</p>}</div>
            {worth >= 1 && worth < 50 && <Note>With under $50 in a market, even small trades move the price a lot.</Note>}
            {closed && <Note kind="warn">{closed}</Note>}
            <StockCheck asset={asset} />
            {address ? <Button type="submit" className="btn main-action wide" disabled={busy || !!closed || unsure}>{busy ? 'Working…' : 'Create market'}</Button> : <Button type="button" className="btn main-action wide" onClick={() => askToConnect()}>Connect wallet</Button>}
            {tried && !ok && <p className="bad" role="alert">Please fix the marked fields first.</p>}
          </section>
        </form>
        <aside className="card" aria-label="Preview"><p className="muted small">Preview</p><h2 style={{ overflowWrap: 'anywhere' }}>{title.trim() || 'Your market'}</h2>
          <Blocks shares={weights.map((w) => (sum ? w / sum : 1 / weights.length))} size="tall" />
          <ul className="lines">{parts.map((p, i) => <li key={p.key} className="row"><Swatch i={i} /><span className="grow clip">{p.name || `Part ${i + 1}`}</span><span className="strong">{`${weights[i] / 100}%`}</span><span className="muted">{usd((weights[i] / 10_000 / (Number(per) || 1)) * price)}</span></li>)}</ul>
          <p className="hint">Prices shown are the opening prices. Trading moves them.</p>
        </aside>
      </div>
    </>
  )
}
