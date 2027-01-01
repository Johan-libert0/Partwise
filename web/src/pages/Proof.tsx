// Live proof: what the contract holds next to what it owes, read from the network at one moment.
import { Empty, Problem, Skeleton } from '../components/ui.tsx'
import { assetById, D, explorer, IS_TEST } from '../lib/config.ts'
import { useProof } from '../lib/data.ts'
import { num, pct, toNum } from '../lib/format.ts'
import { allBacked, covered, marketOk, tokenOk } from '../lib/proof.ts'

const Out = ({ to, label, children }: { to: string; label?: string; children: string }) => (explorer(to) ? <a href={explorer(to)!} target="_blank" rel="noreferrer" aria-label={label}>{children}</a> : <span className="muted">–</span>)
const Share = ({ have, need, ok }: { have: bigint; need: bigint; ok: boolean }) => <span className={ok ? 'up' : 'down'}>{pct(covered(have, need))}</span>

export default function Proof() {
  const { data, error } = useProof()
  const kind = IS_TEST ? 'test tokens' : 'real tokens'
  const head = <header className="head"><div><h1>Live proof</h1><p>Every part is backed by {kind} held in the contract. Your browser reads these figures from the network itself, so you do not have to believe us.</p></div></header>
  if (!data) return <>{head}<Problem error={error} />{!error && <Skeleton h={420} />}</>
  const good = allBacked(data.tokens, data.markets)
  const tokens = data.tokens.filter((t) => t.held > 0n || t.owed > 0n)
  const block = explorer(`block/${data.block}`)
  const when = <p className="hint">Read at block {block ? <a href={block} target="_blank" rel="noreferrer">{data.block.toLocaleString('en-US')}</a> : data.block.toLocaleString('en-US')}, {new Date(data.at * 1000).toLocaleTimeString('en-GB')}. Renewed every few seconds.</p>
  return (
    <>
      {head}
      <Problem error={error} />
      {tokens.length === 0 ? <section className="card"><Empty title="Nothing has been deposited yet"><p>The contract holds nothing and owes nothing. The first deposit appears here within seconds.</p></Empty>{when}</section> : <>
        <section className="card">
          <h2 className={good ? '' : 'down'}>{good ? 'Everything is fully backed' : 'Something is not fully backed'}</h2>
          <p>{good ? 'The contract holds at least as much of every token as it owes to the people who use it.' : 'At this block the contract holds less than it owes. Check the figures below before you deposit anything.'}</p>
          {when}
        </section>
        <section className="card"><h2>Tokens in the contract</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Token</th><th className="n">Held</th><th className="n">Owed</th><th className="n">Backed</th><th className="n">Check</th></tr></thead>
            <tbody>{tokens.map((t) => { const a = assetById(t.id)!; return <tr key={t.id}><td className="strong">{a.name}</td><td className="n">{num(toNum(t.held, a.decimals), 6)}</td><td className="n">{num(toNum(t.owed, a.decimals), 6)}</td><td className="n"><Share have={t.held} need={t.owed} ok={tokenOk(t)} /></td><td className="n"><Out to={`token/${a.token}`} label={`Check the ${a.name} token`}>Token</Out></td></tr> })}</tbody>
          </table></div>
          <p className="hint">Owed means everything people can take out: the tokens behind every part, trading fees that have not been collected, and withdrawals on hold.</p>
        </section>
        {data.markets.length > 0 && <section className="card"><h2>Parts and the tokens behind them</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Market</th><th className="n">Tokens behind it</th><th className="n hide-small">Parts they cover</th><th className="n hide-small">Parts that exist</th><th className="n">Backed</th></tr></thead>
            <tbody>{data.markets.map((m) => { const a = assetById(m.asset)!; return <tr key={m.id}><td className="strong">{m.title}</td><td className="n">{num(toNum(m.sets, a.decimals), 6)} {a.symbol}</td><td className="n hide-small">{num(toNum(m.covers, 18))}</td><td className="n hide-small">{num(toNum(m.exist, 18))}</td><td className="n"><Share have={m.covers} need={m.exist} ok={marketOk(m)} /></td></tr> })}</tbody>
          </table></div>
          <p className="hint">Parts are counted for each part of a market, in wallets and in the market together. One full set of parts always turns back into its token.</p>
        </section>}
      </>}
      <section className="card"><h2>Check it yourself</h2>
        <ol className="steps">
          <li><div><h3>See what the contract holds</h3><p className="muted">{explorer('') ? <>Open <Out to={`address/${D.hub}?tab=tokens`}>the contract’s own page</Out> on the network’s explorer. Its list of tokens is the “Held” column.</> : 'Ask the network for the contract’s balance of each token.'}</p></div></li>
          <li><div><h3>See what it owes</h3><p className="muted">Ask the same contract for “getAsset” with a token’s number, from 0 to {data.tokens.length - 1}. The value called “held” is the contract’s own record, the “Owed” column.</p></div></li>
          <li><div><h3>Compare the two</h3><p className="muted">What it holds must never be less than what it owes.</p></div></li>
        </ol>
        <p className="hint">This proves that the tokens are there. It does not replace an audit of the contract, and it says nothing about the price of a part.</p>
      </section>
    </>
  )
}
