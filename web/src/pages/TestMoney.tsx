import { useState } from 'react'
import { testDeskAbi } from '../../../shared/abi.ts'
import { AButton, AmountInput, Button, Coin, Note, Skeleton, Tabs } from '../components/ui.tsx'
import { askToConnect } from '../components/Wallet.tsx'
import { assets, D } from '../lib/config.ts'
import { useMarkets, useMine, useNow } from '../lib/data.ts'
import { num, plain, span, toNum, toUnits, usd } from '../lib/format.ts'
import { approveStep, run } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'
import NotFound from './NotFound.tsx'

const FAUCET = 'https://faucet.testnet.chain.robinhood.com'
export default function TestMoney() {
  const { address } = useWallet()
  const { markets, settings } = useMarkets()
  const { data: mine } = useMine(address, markets)
  const now = useNow()
  const sold = assets.filter((a) => a.origin === 'ours')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [id, setId] = useState(sold[0]?.id ?? 0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  if (!D.desk || !D.dollars) return <NotFound />
  if (!settings) return <Skeleton h={400} />
  const desk = { address: D.desk, abi: testDeskAbi } as const
  const a = sold.find((x) => x.id === id)!
  const price = settings.assets.find((x) => x.id === id)?.usd ?? 0
  const decimals = side === 'buy' ? 6 : a.decimals
  const unit = side === 'buy' ? 'tUSD' : a.symbol
  const amount = toUnits(text, decimals)
  const have = side === 'buy' ? mine?.dollars ?? 0n : mine?.tokens.get(a.id) ?? 0n
  const gets = amount && price ? (side === 'buy' ? toNum(amount, 6) / price : toNum(amount, a.decimals) * price) : 0
  const error = text && !amount ? 'Enter an amount above zero.' : address && mine && amount && amount > have ? `You have ${num(toNum(have, decimals), 6)} ${unit}.` : null
  const wait = mine ? mine.nextClaimAt - now : 0
  async function swap() {
    if (!amount) return
    setBusy(true)
    // Allow 2% movement between the quote and the swap.
    const min = toUnits((gets * 0.98).toFixed(side === 'buy' ? a.decimals : 6), side === 'buy' ? a.decimals : 6) ?? 1n
    await run(side === 'buy' ? `Get test ${a.symbol}` : `Sell test ${a.symbol}`, [approveStep(side === 'buy' ? D.dollars! : a.token, unit, D.desk!, amount), { label: 'Swap', call: { ...desk, functionName: side, args: [a.token, amount, min] } }], side === 'buy' ? `Test ${a.symbol} is in your wallet.` : 'Test dollars are in your wallet.', () => setText((t) => (t === text ? '' : t)))
    setBusy(false)
  }
  return (
    <>
      <header className="head"><div><h1>Get test money</h1><p>Everything here is free and has no value. Never pay anyone for it.</p></div></header>
      <div className="sections">
        <section className="card"><h2>1. Test ETH and official test stocks</h2>
          <p className="muted">You need a little test ETH to pay network fees. Robinhood’s faucet also gives test TSLA, AMZN, PLTR, NFLX and AMD. You can claim about once a day.</p>
          {mine && <p><span className="strong">{num(toNum(mine.eth, 18), 6)} ETH</span> <span className="muted">in your wallet</span></p>}
          <div className="row wrap"><AButton className="btn main-action" href={FAUCET} target="_blank" rel="noreferrer">Open Robinhood’s faucet</AButton></div>
          <p className="hint">It asks for your public address. Never enter a recovery phrase or private key.</p>
        </section>
        <section className="card"><h2>2. Test dollars</h2>
          <p className="muted">Claim 1,000 test dollars every 24 hours. Use them to buy parts directly, or to get the test tokens below.</p>
          {mine && <p><span className="strong">{usd(toNum(mine.dollars, 6))}</span> <span className="muted">in your wallet</span></p>}
          <div>{!address ? <Button type="button" className="btn main-action" onClick={() => askToConnect()}>Connect wallet</Button> : <Button type="button" className="btn main-action" disabled={!mine || wait > 0} onClick={() => run('Claim test dollars', [{ label: 'Claim', call: { ...desk, functionName: 'claim', args: [] } }], '1,000 test dollars are in your wallet.')}>{wait > 0 ? `Next claim in ${span(wait)}` : 'Claim 1,000 test dollars'}</Button>}</div>
          {mine && mine.eth === 0n && <Note kind="warn">Your wallet has no test ETH, so it cannot pay the network fee. Do step 1 first.</Note>}
        </section>
      </div>
      <section className="card" style={{ maxWidth: 560 }}><h2>3. Swap test dollars for test tokens</h2>
        <Tabs label="Direction" value={side} onChange={(v) => { setSide(v); setText('') }} options={[{ id: 'buy', name: 'Get tokens' }, { id: 'sell', name: 'Back to dollars' }]} />
        <div className="row"><Coin asset={a} /><div className="field grow"><label htmlFor="m-token">Token</label><select id="m-token" className="input" value={id} onChange={(e) => { setId(Number(e.target.value)); setText('') }}>{sold.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.symbol})</option>)}</select></div></div>
        <AmountInput id="m-amount" label="You pay" value={text} onChange={setText} unit={unit} error={error} max={address && mine ? { text: num(toNum(have, decimals)), value: plain(have, decimals) } : undefined} />
        <dl className="lines"><div><dt>Reference price</dt><dd>{usd(price)}</dd></div><div><dt>You receive about</dt><dd className="strong">{gets ? (side === 'buy' ? `${num(gets, 6)} ${a.symbol}` : usd(gets)) : '–'}</dd></div></dl>
        {address ? <Button type="button" className="btn main-action wide" disabled={!amount || !!error || busy} onClick={swap}>{busy ? 'Working…' : 'Swap'}</Button> : <Button type="button" className="btn main-action wide" onClick={() => askToConnect()}>Connect wallet</Button>}
      </section>
    </>
  )
}
