// Weekly report: what traders paid for each part over the last seven days, and what changed most.
import { useMemo, useSyncExternalStore } from 'react'
import { Empty, LinkButton, Problem, Skeleton } from '../components/ui.tsx'
import { PartsBar, SharePicture } from '../components/Worth.tsx'
import { weekPicture } from '../lib/card.ts'
import { BRAND, IS_TEST, SITE } from '../lib/config.ts'
import { useMarkets, useNow, type Market } from '../lib/data.ts'
import { date, pct, usd } from '../lib/format.ts'
import { MIN_HELD, move, week, whose, type Change } from '../lib/worth.ts'

const narrow = window.matchMedia('(max-width: 720px)')
const useNarrow = () => useSyncExternalStore((f) => (narrow.addEventListener('change', f), () => narrow.removeEventListener('change', f)), () => narrow.matches)
const day = (time: number) => new Date(time * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const told = (c: Change) => move(c.by, 0, c.whole, 7)
const TITLE = 'What the crowd thinks this week'

export default function Report() {
  const { markets, history, error, loading } = useMarkets()
  const now = Math.floor(useNow() / 60) * 60
  const small = useNarrow()
  const w = useMemo(() => (markets && history ? week<Market>(markets, history, now) : null), [markets, history, now])
  if (loading || !w) return <><header className="head"><div><h1>{TITLE}</h1></div></header><Problem error={error} />{!error && <Skeleton h={420} />}</>
  if (!w.list.length) return (
    <><header className="head"><div><h1>{TITLE}</h1><p>What traders paid for each part of a token, and what changed most.</p></div></header>
      <Problem error={error} />
      <section className="card"><Empty title="No report yet"><p>A market appears here once it holds ${MIN_HELD}. With less, one small purchase changes the price too much.</p><LinkButton className="btn main-action" to="/markets" viewTransition>View markets</LinkButton></Empty></section></>
  )
  const { list, top, left } = w
  const dates = `${day(w.from)} to ${day(now)}`
  const best = top && top.m.parts[top.part]
  const of = top && `${whose(best!.name)} share of ${top.m.asset.name}`
  const draw = () => weekPicture({
    title: TITLE, dates, brand: BRAND, site: SITE, top: top && { answer: pct(best!.share), of: of!, move: told(top) },
    markets: list.map(({ m }) => ({ name: m.asset.name, parts: m.parts.map((p) => ({ name: p.name, share: p.share })) })), more: list.length - 4,
    source: `${IS_TEST ? 'Test money, no real value. ' : ''}Set by traders, ${date(now * 1000)}`,
  })
  return (
    <div className="worth report">
      <Problem error={error} />
      <header className="head"><div><h1>{TITLE}</h1><p>{dates}. What traders paid for each part, not a forecast.</p></div>
        <div className="row wrap"><SharePicture draw={draw} name={`${BRAND} week to ${day(now)}`} alt={`${TITLE}, ${dates}.${top ? ` Biggest change: ${of}, ${pct(best!.share)}.` : ''}`} /></div></header>
      <section><h2>Biggest change</h2>
        {top ? <><p className="worth-answer">{pct(best!.share)} <span>{of}</span></p><p className={told(top).up ? 'up' : 'down'}>{told(top).text}</p></> : <p>No part changed in price.</p>}
      </section>
      {list.map(({ m, change }) => (
        <section key={m.id} aria-label={m.title}>
          <div className="head"><h2>{m.asset.name} ({m.asset.symbol}){list.some((x) => x.m !== m && x.m.asset.id === m.asset.id) && `: ${m.title}`}</h2><p className="hint">{change ? <>{m.parts[change.part].name} <span className={told(change).up ? 'up' : 'down'}>{told(change).text}</span></> : 'No change'}, {usd(m.valueUsd)} held</p></div>
          <PartsBar m={m} rows={small || m.parts.length > 6} />
        </section>
      ))}
      <p className="hint">{left > 0 && `${left === 1 ? 'One market holds' : `${left} markets hold`} less than $${MIN_HELD} and ${left === 1 ? 'is' : 'are'} left out, because one small purchase would change the price too much. `}Parts are trading units, not legal claims on a company’s business.</p>
    </div>
  )
}
