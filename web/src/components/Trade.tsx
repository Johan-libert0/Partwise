import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { hubAbi, zapAbi } from '../../../shared/abi.ts'
import { backingFor, costOfTrade } from '../../../shared/math.ts'
import { D, provenTime, pub, type Asset } from '../lib/config.ts'
import { useNow, type Market, type Mine, type Settings } from '../lib/data.ts'
import { DOLLARS, DOLLARS_NAME, EXCHANGE, swapData, swapQuote, viaDollars } from '../lib/exchange.ts'
import { num, pct, plain, span, toNum, toUnits, usd } from '../lib/format.ts'
import { approveStep, deadline, explain, run, type Step } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'
import { StockCheck, useStockCheck } from './StockCheck.tsx'
import { AmountInput, Button, Countdown, Note, Tabs } from './ui.tsx'
import { askToConnect } from './Wallet.tsx'

type P = { market: Market; mine: Mine | undefined; settings: Settings }
const hub = { address: D.hub, abi: hubAbi } as const
/** ETH kept back so the wallet can still pay network fees. */
const GAS_RESERVE = 200_000_000_000_000n
export const balanceOf = (m: Mine | undefined, a: Asset) => (a.origin === 'wrapped' ? m?.eth : m?.tokens.get(a.id)) ?? 0n
export const spendable = (m: Mine | undefined, a: Asset) => {
  const b = balanceOf(m, a)
  return a.origin === 'wrapped' ? (b > GAS_RESERVE ? b - GAS_RESERVE : 0n) : b
}
export const payWith = (a: Asset, amount: bigint): { approve: Step[]; value?: bigint } =>
  a.origin === 'wrapped' ? { approve: [], value: amount } : { approve: [approveStep(a.token, a.symbol, D.hub, amount)] }

/** Why new money cannot come in right now, or null if it can. */
export function closedReason(s: Settings, a: Asset, now: number): string | null {
  const x = s.assets.find((y) => y.id === a.id)
  if (s.paused) return 'New deposits are paused. Withdrawals still work.'
  if (!x?.enabled) return `Deposits of ${a.symbol} are closed. Withdrawals still work.`
  if (x.holdUntil > now) return `${a.symbol} is on a safety hold for ${span(x.holdUntil - now)}. Deposits reopen when it ends.`
  if (!x.usd) return 'The reference price is unavailable, so deposits are paused. Withdrawals still work.'
  return null
}
export function limitError(s: Settings, mine: Mine | undefined, addUsd: number): string | null {
  if (addUsd > 0 && addUsd < s.minTrade) return `The minimum is ${usd(s.minTrade)}.`
  if (mine && mine.walletUsd + addUsd > s.walletCap) return `Over your deposit limit. You can add up to ${usd(Math.max(0, s.walletCap - mine.walletUsd))} more.`
  if (s.totalUsd + addUsd > s.totalCap) return `Over the platform’s limit. There is room for ${usd(Math.max(0, s.totalCap - s.totalUsd))} more.`
  return null
}
/** Shown before a withdrawal that the safety rules would hold. */
export function useExitWait(mine: Mine | undefined, a: Asset): number {
  useNow() // redraws every second
  const last = mine?.lastDeposit.get(a.id) ?? 0
  return last ? Math.min(62, Math.max(0, last + 62 - provenTime())) : 0
}
export function ExitNotice({ mine, asset, settings, amountUsd }: { mine: Mine | undefined; asset: Asset; settings: Settings; amountUsd: number }) {
  const now = useNow()
  const s = settings.assets.find((x) => x.id === asset.id)
  if (mine && mine.holdUntil > now) return <Note kind="warn" icon="clock">This wallet is on a safety hold. Withdrawals will be queued and paid in <Countdown to={mine.holdUntil} />.</Note>
  if (s && s.holdUntil > now) return <Note kind="warn" icon="clock">{asset.symbol} is on a safety hold. Your withdrawal will be queued and paid in <Countdown to={s.holdUntil} />.</Note>
  if (s && amountUsd > settings.totalCap / 20 && amountUsd > (toNum(s.held, asset.decimals) * s.usd) / 2)
    return <Note kind="warn" icon="clock">This is more than half of all {asset.symbol} here, so it will be queued for 48 hours. Smaller amounts are paid at once.</Note>
  return null
}
const useLater = <T,>(v: T) => {
  const [x, set] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => set(v), 250)
    return () => clearTimeout(t)
  }, [v])
  return x
}

export function TradePanel({ market: m, mine, settings: s, part, setPart }: P & { part: number; setPart: (i: number) => void }) {
  const { address } = useWallet()
  const now = useNow()
  const [side, setSide] = useState<'buy' | 'sell' | 'switch'>('buy')
  const [by, setBy] = useState<'spend' | 'receive'>('spend')
  const [money, setMoney] = useState<'token' | 'dollars'>('token')
  const [text, setText] = useState('')
  const [slip, setSlip] = useState(1)
  const [to, setTo] = useState(part === 0 ? 1 : 0)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (to === part) setTo(part === 0 ? 1 : 0) }, [part, to])
  const wait = useExitWait(mine, m.asset)
  const canDollar = viaDollars(m.asset)
  const unsure = useStockCheck(m.asset) && side === 'buy'
  const dollars = canDollar && money === 'dollars' && side !== 'switch'
  const p = m.parts[part]
  const inPart = side !== 'buy' || by === 'receive'
  const unitIn = inPart ? p.symbol : dollars ? DOLLARS : m.asset.symbol
  const typed = toUnits(text, inPart ? 18 : dollars ? 6 : m.asset.decimals)
  const have = mine?.parts.get(p.address) ?? 0n

  // The typed amount, turned into what is really sent.
  let input = typed
  let outOfReach = false
  if (side === 'buy' && by === 'receive' && typed) {
    const need = backingFor(m.reserves, m.weights, part, toNum(typed, 18), m.partsPerToken, s.feeBps)
    if (need === null) [input, outOfReach] = [null, true]
    else {
      const amount = dollars ? need * m.assetUsd : need
      input = toUnits((amount * 1.000001).toFixed(dollars ? 6 : m.asset.decimals), dollars ? 6 : m.asset.decimals)
    }
  }
  // Only a wallet that holds the parts can try a switch out. Until its balance is known, the answer is an estimate.
  const exact = !!address && !!input && input <= have
  const wanted = `${side}:${part}:${to}:${dollars}:${side === 'switch' && exact}:${m.reserves.join()}:${input ?? ''}`
  const later = useLater(wanted)
  const quote = useQuery({
    queryKey: ['chain', 'quote', m.id, later, address, m.reserves.join()],
    enabled: !!input && later === wanted,
    placeholderData: (x) => x,
    // The outside exchange can miss a request, and its price moves: try again, and keep the quote fresh.
    retry: (n) => dollars && !!D.exchange && n < 1,
    retryDelay: 3_000,
    refetchInterval: dollars && D.exchange ? 45_000 : false,
    queryFn: async () => {
      const who = address ?? '0x0000000000000000000000000000000000000001'
      const [id, k] = [BigInt(m.id), BigInt(part)]
      if (side === 'buy') {
        const backing = dollars ? await swapQuote(m.asset, true, input!) : input!
        const [out, fee] = await pub.readContract({ ...hub, functionName: 'quoteBuy', args: [id, k, backing, who] })
        return { key: later, out, fee, backing }
      }
      const [backing, fee] = await pub.readContract({ ...hub, functionName: 'quoteSell', args: [id, k, input!, who] })
      if (side === 'sell') {
        const out = dollars ? await swapQuote(m.asset, false, backing) : backing
        return { key: later, out, fee, backing }
      }
      if (!exact) {
        // Without the parts the exact answer cannot be tried out, so estimate from two separate quotes.
        const [out] = await pub.readContract({ ...hub, functionName: 'quoteBuy', args: [id, BigInt(to), backing + fee, who] })
        return { key: later, out, fee, backing }
      }
      const { result } = await pub.simulateContract({ ...hub, account: who, functionName: 'switchPart', args: [id, k, BigInt(to), input!, 0n, deadline()] })
      return { key: later, out: result, fee, backing }
    },
  })
  // A quote counts only for exactly what is on screen now.
  const q = input && quote.data?.key === wanted ? quote.data : null
  const min = q ? (q.out * BigInt(Math.round((100 - slip) * 100))) / 10_000n : 0n
  const backing = q ? toNum(q.backing, m.asset.decimals) : 0
  const outPart = m.parts[side === 'switch' ? to : part]
  const outText = !q ? '–' : side === 'sell' ? (dollars ? usd(toNum(q.out, 6)) : `${num(toNum(q.out, m.asset.decimals), 6)} ${m.asset.symbol}`) : `${num(toNum(q.out, 18))} ${outPart.symbol}`
  // With dollars, the exchange's own cost is part of the total.
  const inTokens = (d: bigint) => (m.assetUsd ? toNum(d, 6) / m.assetUsd : 0)
  const worthIn = side === 'buy' ? (dollars && input ? inTokens(input) : backing) : typed ? toNum(typed, 18) * p.perToken : 0
  const worthOut = !q ? 0 : side === 'sell' ? (dollars ? inTokens(q.out) : backing) : toNum(q.out, 18) * outPart.perToken
  const cost = q ? costOfTrade(worthIn, worthOut) : 0

  const funds = side === 'buy' ? (dollars ? mine?.dollars ?? 0n : spendable(mine, m.asset)) : have
  const fundsDecimals = side === 'buy' ? (dollars ? 6 : m.asset.decimals) : 18
  const closed = side === 'buy' ? closedReason(s, m.asset, now) : null
  let error: string | null = null
  if (text && !typed) error = 'Enter an amount above zero.'
  else if (outOfReach || (quote.isError && input && later === wanted)) error = outOfReach ? 'The market cannot supply that many.' : explain(quote.error)
  else if (address && mine && input && input > funds) error = `You have ${num(toNum(funds, fundsDecimals), 6)} ${side === 'buy' ? (dollars ? DOLLARS : m.asset.symbol) : p.symbol}${side === 'buy' && m.asset.origin === 'wrapped' ? ' after keeping a little for fees' : ''}.`
  else if (side === 'buy' && q) error = limitError(s, mine, backing * m.assetUsd)

  async function submit() {
    if (!input || !q) return
    setBusy(true)
    const id = BigInt(m.id)
    const k = BigInt(part)
    let steps: Step[]
    if (dollars) {
      const less = (x: bigint) => (x * BigInt(Math.round((100 - slip) * 100))) / 10_000n
      // Made after the approval, so the exchange's price is only seconds old when the wallet asks to sign.
      const order = async () => {
        const by = deadline()
        const base = { dollars: D.dollars!, amount: input!, exchange: EXCHANGE!, id, part: k, minOut: min, deadline: by }
        if (side === 'buy') return { ...base, data: await swapData(m.asset, true, input!, slip, by), minBacking: less(q.backing) }
        // The exchange needs the exact amount to swap: what this sale pays right now. If it pays less by then, nothing happens.
        const [exactly] = await pub.readContract({ ...hub, functionName: 'quoteSell', args: [id, k, input!, address!], blockTag: 'latest' })
        return { ...base, data: await swapData(m.asset, false, exactly, slip, by), minBacking: D.exchange ? exactly : less(q.backing) }
      }
      steps = [
        side === 'buy' ? approveStep(D.dollars!, DOLLARS, D.zap, input) : approveStep(p.address, p.symbol, D.zap, input),
        { label: side === 'buy' ? `Buy ${p.symbol}` : `Sell ${p.symbol}`, call: async () => ({ address: D.zap, abi: zapAbi, functionName: side, args: [await order()] }) },
      ]
    } else if (side === 'buy') {
      const pay = payWith(m.asset, input)
      steps = [...pay.approve, { label: `Buy ${p.symbol}`, call: { ...hub, functionName: 'buy', args: [id, k, input, min, address!, deadline()], value: pay.value } }]
    } else if (side === 'sell') steps = [{ label: `Sell ${p.symbol}`, call: { ...hub, functionName: 'sell', args: [id, k, input, min, address!, deadline()] } }]
    else steps = [{ label: `Switch to ${outPart.symbol}`, call: { ...hub, functionName: 'switchPart', args: [id, k, BigInt(to), input, min, deadline()] } }]
    const title = side === 'buy' ? `Buy ${p.symbol}` : side === 'sell' ? `Sell ${p.symbol}` : `Switch ${p.symbol} to ${outPart.symbol}`
    await run(title, steps, side === 'sell' ? 'Sold. If the withdrawal was held, it is listed in your portfolio.' : `${outPart.symbol} is now in your wallet.`, () => setText((t) => (t === text ? '' : t)))
    setBusy(false)
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Tabs label="Trade type" value={side} onChange={(v) => { setSide(v); setText('') }} options={[{ id: 'buy', name: 'Buy' }, { id: 'sell', name: 'Sell' }, { id: 'switch', name: 'Switch' }]} />
      <div className="field">
        <label htmlFor="t-part">{side === 'buy' ? 'Part to buy' : side === 'sell' ? 'Part to sell' : 'From'}</label>
        <select id="t-part" className="input" value={part} onChange={(e) => setPart(Number(e.target.value))}>{m.parts.map((x) => <option key={x.index} value={x.index}>{x.name} ({x.symbol})</option>)}</select>
      </div>
      {side === 'switch' && (
        <div className="field">
          <label htmlFor="t-to">To</label>
          <select id="t-to" className="input" value={to} onChange={(e) => setTo(Number(e.target.value))}>{m.parts.filter((x) => x.index !== part).map((x) => <option key={x.index} value={x.index}>{x.name} ({x.symbol})</option>)}</select>
        </div>
      )}
      {canDollar && side !== 'switch' && <Tabs label={side === 'buy' ? 'Pay with' : 'Receive'} value={money} onChange={(v) => { setMoney(v); setText('') }} options={[{ id: 'token', name: m.asset.symbol }, { id: 'dollars', name: DOLLARS_NAME }]} />}
      <AmountInput id="t-amount" label={side !== 'buy' ? 'Amount' : by === 'spend' ? 'You pay' : 'You receive'} value={text} onChange={setText} unit={unitIn} error={error}
        max={address && mine && !(side === 'buy' && by === 'receive') ? { text: num(toNum(funds, fundsDecimals)), value: plain(funds, fundsDecimals) } : undefined}
        note={side === 'buy' ? <button type="button" className="link-btn small" onClick={() => { setBy(by === 'spend' ? 'receive' : 'spend'); setText('') }}>{by === 'spend' ? `Enter an amount of ${p.symbol} instead` : 'Enter what you want to pay instead'}</button> : undefined} />
      <dl className="lines" aria-live="polite">
        {side === 'buy' && by === 'receive' && <div><dt>You pay about</dt><dd>{q ? (dollars ? usd(toNum(input!, 6)) : `${num(toNum(input!, m.asset.decimals), 6)} ${m.asset.symbol}`) : '–'}</dd></div>}
        <div><dt>You receive about</dt><dd className="strong">{outText}</dd></div>
        <div><dt>Total cost, fee included</dt><dd className={cost > 0.1 ? 'down' : ''}>{q ? pct(cost, 2) : '–'}</dd></div>
        <div><dt>Trading fee ({s.feeBps / 100}%)</dt><dd>{q ? usd(toNum(q.fee, m.asset.decimals) * m.assetUsd) : '–'}</dd></div>
        <div><dt><label htmlFor="t-slip">Stop if the price moves over</label></dt><dd>
          <select id="t-slip" value={slip} onChange={(e) => setSlip(Number(e.target.value))} style={{ border: 0, background: 'none', fontWeight: 500, minHeight: 28 }}>{[0.5, 1, 3, 5].map((x) => <option key={x} value={x}>{x}%</option>)}</select></dd></div>
      </dl>
      {cost > 0.1 && !error && <Note kind="warn">This trade is large for this market. You would lose {pct(cost, 1)} of its value to the price change and fee. A smaller amount costs less.</Note>}
      {side === 'sell' && <ExitNotice mine={mine} asset={m.asset} settings={s} amountUsd={backing * m.assetUsd} />}
      {closed && <Note kind="warn">{closed}</Note>}
      {side === 'buy' && <StockCheck asset={m.asset} />}
      {!address ? <Button type="button" className="btn main-action wide" onClick={() => askToConnect()}>Connect wallet</Button>
        : side === 'sell' && wait > 0 ? <><Button type="button" className="btn wide" disabled>Ready in {span(wait)}</Button><p className="hint">Withdrawals within 60 seconds of a deposit are held for 48 hours, so we wait for you.</p></>
        : <Button type="button" className="btn main-action wide" disabled={!q || !mine || (side === 'switch' && !exact) || !!error || !!closed || unsure || busy} onClick={submit}>{busy ? 'Working…' : side === 'buy' ? `Buy ${p.symbol}` : side === 'sell' ? `Sell ${p.symbol}` : `Switch to ${outPart.symbol}`}</Button>}
    </div>
  )
}

export function SetsPanel({ market: m, mine, settings: s }: P) {
  const { address } = useWallet()
  const now = useNow()
  const [mode, setMode] = useState<'make' | 'redeem'>('make')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const wait = useExitWait(mine, m.asset)
  const a = m.asset
  const unsure = useStockCheck(a) && mode === 'make'
  const scale = BigInt(m.partsPerToken) * 10n ** BigInt(18 - a.decimals)
  const smallest = m.parts.reduce((x, p) => { const b = mine?.parts.get(p.address) ?? 0n; return x === null || b < x ? b : x }, null as bigint | null) ?? 0n
  const max = mode === 'make' ? spendable(mine, a) : smallest / scale
  const amount = toUnits(text, a.decimals)
  const worth = amount ? toNum(amount, a.decimals) * m.assetUsd : 0
  const closed = mode === 'make' ? closedReason(s, a, now) : null
  let error: string | null = null
  if (text && !amount) error = 'Enter an amount above zero.'
  else if (address && mine && amount && amount > max) error = mode === 'make' ? `You have ${num(toNum(max, a.decimals), 6)} ${a.symbol}.` : `You have enough parts for ${num(toNum(max, a.decimals), 6)} ${a.symbol}. A full set needs every part.`
  else if (mode === 'make' && amount) error = limitError({ ...s, minTrade: 0 }, mine, worth)
  async function submit() {
    if (!amount) return
    setBusy(true)
    const pay = payWith(a, amount)
    const clear = () => setText((t) => (t === text ? '' : t))
    await (mode === 'make'
      ? run(`Split ${a.symbol}`, [...pay.approve, { label: 'Split into parts', call: { ...hub, functionName: 'makeSets', args: [BigInt(m.id), amount], value: pay.value } }], 'Every part is now in your wallet.', clear)
      : run(`Withdraw ${a.symbol}`, [{ label: 'Join parts and withdraw', call: { ...hub, functionName: 'redeemSets', args: [BigInt(m.id), amount] } }], 'Done. If the withdrawal was held, it is listed in your portfolio.', clear))
    setBusy(false)
  }
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Tabs label="Full sets" value={mode} onChange={(v) => { setMode(v); setText('') }} options={[{ id: 'make', name: `Split ${a.symbol}` }, { id: 'redeem', name: 'Join and withdraw' }]} />
      <p className="muted small">{mode === 'make' ? `Deposit ${a.symbol} and receive every part. No fee, and it does not affect prices.` : `Return one of every part and get your ${a.symbol} back. No fee, and it always works.`}</p>
      <AmountInput id="s-amount" label={mode === 'make' ? 'Deposit' : 'Withdraw'} value={text} onChange={setText} unit={a.symbol} error={error} max={address && mine ? { text: num(toNum(max, a.decimals)), value: plain(max, a.decimals) } : undefined} note={worth ? `Worth about ${usd(worth)}` : undefined} />
      <div className="stack small">
        <p className="field-label">{mode === 'make' ? 'You receive' : 'You return'}</p>
        <ul className="legend">{m.parts.map((p) => <li key={p.index}><span className="clip">{p.symbol}</span><span className="val">{amount ? num(toNum(amount * scale, 18)) : '–'}</span></li>)}</ul>
      </div>
      {mode === 'redeem' && <ExitNotice mine={mine} asset={a} settings={s} amountUsd={worth} />}
      {closed && <Note kind="warn">{closed}</Note>}
      {mode === 'make' && <StockCheck asset={a} />}
      {!address ? <Button type="button" className="btn main-action wide" onClick={() => askToConnect()}>Connect wallet</Button>
        : mode === 'redeem' && wait > 0 ? <><Button type="button" className="btn wide" disabled>Ready in {span(wait)}</Button><p className="hint">Withdrawals within 60 seconds of a deposit are held for 48 hours, so we wait for you.</p></>
        : <Button type="button" className="btn main-action wide" disabled={!amount || !!error || !!closed || unsure || busy} onClick={submit}>{busy ? 'Working…' : mode === 'make' ? `Split ${a.symbol}` : `Withdraw ${a.symbol}`}</Button>}
    </div>
  )
}

export function FundPanel({ market: m, mine, settings: s }: P) {
  const { address } = useWallet()
  const now = useNow()
  const [mode, setMode] = useState<'add' | 'remove'>('add')
  const [text, setText] = useState('')
  const [share, setShare] = useState(100)
  const [busy, setBusy] = useState(false)
  const wait = useExitWait(mine, m.asset)
  const a = m.asset
  const unsure = useStockCheck(a)
  const pos = mine?.pools.get(m.id) ?? { shares: 0n, fees: 0n }
  const amount = toUnits(text, a.decimals)
  const max = spendable(mine, a)
  const worth = amount ? toNum(amount, a.decimals) * m.assetUsd : 0
  const closed = mode === 'add' ? closedReason(s, a, now) : null
  let error: string | null = null
  if (text && !amount) error = 'Enter an amount above zero.'
  else if (address && mine && amount && amount > max) error = `You have ${num(toNum(max, a.decimals), 6)} ${a.symbol}.`
  else if (amount) error = limitError({ ...s, minTrade: 0 }, mine, worth)
  const taking = (pos.shares * BigInt(share)) / 100n
  // Preview of what comes back: full sets as the token, the rest as parts.
  const outs = m.reserves.map((r) => (m.poolShares ? (r * taking) / m.poolShares : 0n))
  const scale = BigInt(m.partsPerToken) * 10n ** BigInt(18 - a.decimals)
  const back = outs.reduce((x, y) => (y < x ? y : x), outs[0]) / scale
  const largest = m.reserves.reduce((x, y) => (y > x ? y : x), 0n)
  const sets = amount ? amount * scale : 0n
  const extra = m.reserves.map((r) => (sets && largest ? sets - (r * sets) / largest : 0n))
  async function act(kind: 'add' | 'remove' | 'fees') {
    setBusy(true)
    const id = BigInt(m.id)
    if (kind === 'add' && amount) {
      const pay = payWith(a, amount)
      const minShares = (((m.poolShares * sets) / largest) * 99n) / 100n
      await run(`Fund ${m.title}`, [...pay.approve, { label: 'Add funds', call: { ...hub, functionName: 'addLiquidity', args: [id, amount, minShares, deadline()], value: pay.value } }], 'You now earn a share of every trading fee here.', () => setText((t) => (t === text ? '' : t)))
    } else if (kind === 'remove') await run('Remove funds', [{ label: 'Remove funds', call: { ...hub, functionName: 'removeLiquidity', args: [id, taking, (back * 97n) / 100n, deadline()] } }], 'Done. If the withdrawal was held, it is listed in your portfolio.')
    else await run('Collect fees', [{ label: 'Collect fees', call: { ...hub, functionName: 'claimFees', args: [id] } }], 'Done. If the withdrawal was held, it is listed in your portfolio.')
    setBusy(false)
  }
  const waiting = wait > 0
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Tabs label="Market funding" value={mode} onChange={setMode} options={[{ id: 'add', name: 'Add funds' }, { id: 'remove', name: 'Remove funds' }]} />
      {mode === 'add' ? (
        <>
          <p className="muted small">Your {a.symbol} lets others trade here. Funders share all of the {s.feeBps / 100}% trading fee. Your funds can lose value when prices move.</p>
          <AmountInput id="f-amount" label="Add" value={text} onChange={setText} unit={a.symbol} error={error} max={address && mine ? { text: num(toNum(max, a.decimals)), value: plain(max, a.decimals) } : undefined} note={worth ? `Worth about ${usd(worth)}` : undefined} />
          {extra.some((x) => toNum(x, 18) > 0.0001) && <div className="stack small"><p className="field-label">Parts the market does not need, sent to you</p><ul className="legend">{m.parts.map((p, i) => <li key={i}><span className="clip">{p.symbol}</span><span className="val">{num(toNum(extra[i], 18))}</span></li>)}</ul></div>}
          {closed && <Note kind="warn">{closed}</Note>}
          <StockCheck asset={a} />
          {!address ? <Button type="button" className="btn main-action wide" onClick={() => askToConnect()}>Connect wallet</Button> : <Button type="button" className="btn main-action wide" disabled={!amount || !!error || !!closed || unsure || busy} onClick={() => act('add')}>{busy ? 'Working…' : 'Add funds'}</Button>}
        </>
      ) : pos.shares === 0n ? <p className="muted">You have not funded this market.</p> : (
        <>
          <div className="field"><label htmlFor="f-share">Share to remove: {share}%</label><input id="f-share" type="range" min={1} max={100} value={share} onChange={(e) => setShare(Number(e.target.value))} style={{ accentColor: 'var(--brand)', minHeight: 32 }} /></div>
          <dl className="lines"><div><dt>You receive</dt><dd className="strong">{num(toNum(back, a.decimals), 6)} {a.symbol}</dd></div><div><dt>Plus fees earned</dt><dd>{num(toNum(pos.fees, a.decimals), 6)} {a.symbol}</dd></div>
            {m.parts.map((p, i) => { const x = outs[i] - back * scale; return toNum(x, 18) > 0.0001 ? <div key={i}><dt>Plus {p.name}</dt><dd>{num(toNum(x, 18))} {p.symbol}</dd></div> : null })}</dl>
          <ExitNotice mine={mine} asset={a} settings={s} amountUsd={toNum(back + pos.fees, a.decimals) * m.assetUsd} />
          {waiting ? <Button type="button" className="btn wide" disabled>Ready in {span(wait)}</Button> : <Button type="button" className="btn main-action wide" disabled={busy || taking === 0n} onClick={() => act('remove')}>{busy ? 'Working…' : 'Remove funds'}</Button>}
          <Button type="button" className="btn wide" disabled={busy || waiting || pos.fees === 0n} onClick={() => act('fees')}>Collect fees only</Button>
        </>
      )}
    </div>
  )
}
