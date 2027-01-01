import { useMemo } from 'react'
import { Link } from 'react-router'
import { contestAbi } from '../../../shared/abi.ts'
import { Button, Change, Countdown, Empty, Problem, Skeleton, Swatch } from '../components/ui.tsx'
import { askToConnect } from '../components/Wallet.tsx'
import { contestRanks } from '../lib/book.ts'
import { assetById, D, IS_TEST } from '../lib/config.ts'
import { useMarkets, useNow, type Market } from '../lib/data.ts'
import { dateTime, short } from '../lib/format.ts'
import type { Row, RoundRow } from '../lib/history.ts'
import { isPick, pickedBy, pickResult, picksOf, type Pick } from '../lib/picks.ts'
import { run } from '../lib/tx.ts'
import { useWallet } from '../lib/wallet.ts'
import { RankTable } from './Leaderboard.tsx'

export default function Contest() {
  const { markets, history, settings, error, loading } = useMarkets()
  const rounds = (history ?? []).filter((r): r is RoundRow => r.type === 'round' && !isPick(r.title)).reverse()
  const picks = useMemo(() => picksOf(history ?? []), [history])
  return (
    <>
      <header className="head"><div><h1>Contests</h1><p>Before a company’s results, pick the part you think will gain most. Or enter a trading contest: the highest profit wins.{IS_TEST ? ' This is practice with test money. There are no prizes.' : ' There are no prizes.'}</p></div></header>
      <Problem error={error} />
      {loading ? <Skeleton h={300} /> : picks.length === 0 ? <section className="card"><h2>Earnings week</h2><p className="muted">No earnings-week contest is open. One opens before a company reports its results.</p></section>
        : picks.map((p) => { const m = markets!.find((x) => x.id === p.market); return m && <Earnings key={p.rounds[0]} p={p} m={m} rows={history!} /> })}
      {loading ? null : rounds.length === 0 ? <div className="card"><Empty title="No trading contest is planned"><p>When one is announced, you can enter it here.</p></Empty></div> : rounds.map((r) => <Round key={r.round} r={r} usd={(id) => settings!.assets.find((a) => a.id === id)?.usd ?? 0} rows={history!} />)}
      <section className="card"><h2>How scores work</h2>
        <h3>Earnings week</h3>
        <ul className="stack muted"><li>Each wallet has one pick. If it sends more, only the first counts.</li><li>A part’s gain is the change in its share of the price, from the moment picks close to the end.</li><li>Everyone who picked the part that gained most wins. If two parts tie, both count. If none gained, nobody wins.</li></ul>
        <h3>Trading contest</h3>
        <ul className="stack muted"><li>Only buying and selling parts during the contest counts. Deposits, full sets and funding a market do not.</li><li>Parts you still hold at the end count at the closing price.</li><li>Parts you already had, or that someone sends you, add nothing.</li><li>Anyone can check the result, because every trade is public.</li></ul>
      </section>
    </>
  )
}
function Round({ r, rows, usd }: { r: RoundRow; rows: Parameters<typeof contestRanks>[0]; usd: (id: number) => number }) {
  const now = useNow()
  const { address } = useWallet()
  const entrants = rows.flatMap((x) => (x.type === 'entered' && x.round === r.round ? [x.account] : []))
  const ranks = useMemo(() => contestRanks(rows, entrants, r.startsAt, r.endsAt, (id) => assetById(id)?.decimals ?? 18, usd), [rows, entrants.length]) // eslint-disable-line
  const inIt = !!address && entrants.some((e) => e.toLowerCase() === address.toLowerCase())
  const open = now < r.entryClosesAt
  const phase = now < r.startsAt ? <>Starts in <Countdown to={r.startsAt} /></> : now < r.endsAt ? <>Ends in <Countdown to={r.endsAt} /></> : 'Finished'
  return (
    <section className="card">
      <div className="row between wrap"><h2>{r.title}</h2><span className="tag">{phase}</span></div>
      <dl className="lines"><div><dt>Entry closes</dt><dd>{dateTime(r.entryClosesAt * 1000)}</dd></div><div><dt>Trading</dt><dd>{dateTime(r.startsAt * 1000)} to {dateTime(r.endsAt * 1000)}</dd></div><div><dt>Entrants</dt><dd>{entrants.length}</dd></div></dl>
      {inIt ? <p className="strong up">You have entered.</p> : open ? <div><Button type="button" className="btn main-action" onClick={() => address ? run('Enter contest', [{ label: 'Enter', call: { address: D.contest, abi: contestAbi, functionName: 'enter', args: [BigInt(r.round)] } }], 'You have entered. Good luck.') : askToConnect()}>{address ? 'Enter contest' : 'Connect wallet to enter'}</Button></div> : null}
      {ranks.length > 0 && (now >= r.startsAt ? <><h3>{now >= r.endsAt ? 'Final result' : 'Standings so far'}</h3><RankTable rows={ranks} me={address} /></> : null)}
    </section>
  )
}
function Earnings({ p, m, rows }: { p: Pick; m: Market; rows: Row[] }) {
  const now = useNow()
  const { address } = useWallet()
  const picked = useMemo(() => pickedBy(rows, p), [rows, p])
  const mine = address ? picked.get(address.toLowerCase()) : undefined
  const [open, over] = [now < p.closes, now >= p.ends]
  const { gains, best } = pickResult(rows, p, now)
  const winners = [...picked].flatMap(([a, part]) => (best.includes(part) ? [a] : []))
  const names = best.map((i) => m.parts[i].name).join(' and ')
  const pick = (i: number) => (address ? run(`Pick ${m.parts[i].name}`, [{ label: 'Pick', call: { address: D.contest, abi: contestAbi, functionName: 'enter', args: [BigInt(p.rounds[i])] } }], `Your pick is ${m.parts[i].name}. Good luck.`) : askToConnect())
  return (
    <section className="card">
      <div className="row between wrap"><h2>Which part of {m.asset.name} will gain most?</h2><span className="tag">{open ? <>Picks close in <Countdown to={p.closes} /></> : over ? 'Finished' : <>Ends in <Countdown to={p.ends} /></>}</span></div>
      <dl className="lines"><div><dt>Picks close</dt><dd>{dateTime(p.closes * 1000)}</dd></div><div><dt>Ends</dt><dd>{dateTime(p.ends * 1000)}</dd></div><div><dt>Market</dt><dd><Link to={`/market/${m.id}`} viewTransition>{m.title}</Link></dd></div><div><dt>Picks so far</dt><dd>{picked.size}</dd></div></dl>
      {over ? <p className="strong">{best.length ? `${names} gained most. ${winners.length ? `${winners.length === 1 ? 'One wallet' : `${winners.length} wallets`} picked it: ${winners.slice(0, 20).map(short).join(', ')}${winners.length > 20 ? ' and others' : ''}.` : 'Nobody picked it.'}${address && winners.includes(address.toLowerCase()) ? ' You won.' : ''}` : 'No part gained, so nobody wins this time.'}</p> : null}
      <div className="table-wrap"><table>
        <thead><tr><th>Part</th><th className="n">Picks</th>{open ? <th className="n">Your pick</th> : <th className="n">{over ? 'Gain' : 'Gain so far'}</th>}</tr></thead>
        <tbody>{m.parts.map((x, i) => (
          <tr key={x.index} data-on={mine === i}><td><span className="row"><Swatch i={i} /><span className="strong">{x.name}</span>{mine === i && !open && <span className="tag">Your pick</span>}</span></td><td className="n">{[...picked.values()].filter((v) => v === i).length}</td>
            <td className="n">{!open ? <Change value={gains[i]} /> : mine === i ? <span className="tag">Your pick</span> : mine === undefined ? <Button className="btn small" onClick={() => void pick(i)} aria-label={`Pick ${x.name}`}>Pick</Button> : null}</td></tr>))}</tbody>
      </table></div>
      {open && <p className="hint">A pick is final. It is free, apart from the network fee, and you do not have to buy anything.</p>}
    </section>
  )
}
