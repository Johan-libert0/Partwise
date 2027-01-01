// One question for each part of each market: what is it worth? The answer is the price its traders pay.
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import ActivityRibbon from '../components/ActivityRibbon.jsx'
import { Button, color, Empty, LinkButton, Modal, Problem, Skeleton } from '../components/ui.tsx'
import { reported } from '../../../shared/segments.ts'
import { shareHistory, valueAt } from '../lib/book.ts'
import { picture } from '../lib/card.ts'
import { BRAND, IS_TEST } from '../lib/config.ts'
import { useFigures, useMarkets, useNews, useNow, type Market } from '../lib/data.ts'
import { date, pct, usd } from '../lib/format.ts'
import type { Row } from '../lib/history.ts'
import { limits, sample } from '../lib/series.ts'
import { answers, marks, MIN_HELD, MONTH, move } from '../lib/worth.ts'

const narrow = window.matchMedia('(max-width: 720px)')
const useNarrow = () => useSyncExternalStore((f) => (narrow.addEventListener('change', f), () => narrow.removeEventListener('change', f)), () => narrow.matches)
const scale = (v: number) => `${Number((v * 100).toFixed(2))}%`

export default function Worth() {
  const id = Number(useParams().id)
  const [query] = useSearchParams()
  const { markets, history, error, loading } = useMarkets()
  const news = useNews()
  const now = Math.floor(useNow() / 60) * 60
  const small = useNarrow()
  const [at, setAt] = useState<number | null>(null)
  const [card, setCard] = useState<{ url: string; file: File } | null>(null)
  const m = markets?.find((x) => x.id === id)
  const part = Math.min(Math.max(0, Number(query.get('part')) || 0), (m?.parts.length ?? 1) - 1)
  const points = useMemo(() => (m && history ? shareHistory(history, m.id, part, m.weights) : []), [history, m?.id, part]) // eslint-disable-line
  const samples = useMemo(() => sample(points, now - MONTH, Math.max(now, points[points.length - 1]?.time ?? 0)), [points, now])
  const events = useMemo(() => marks((news.data?.items ?? []).filter((n) => m && n.assets.includes(m.asset.key)), samples.map((s) => s.time), small ? 0.45 : 0.16), [news.data, m?.asset.key, samples, small]) // eslint-disable-line
  const domain = useMemo(() => limits(samples.map((s) => s.value), 1), [samples])
  if (loading || (!m && history?.some((r) => r.type === 'market' && r.id === id))) return <><Problem error={error} /><Skeleton h={220} /><Skeleton h={300} /></>
  if (!m) return <div className="card"><Empty page title="This market does not exist"><p>The address may be mistyped.</p><LinkButton className="btn main-action" to="/markets" viewTransition>See all markets</LinkButton></Empty></div>
  const p = m.parts[part]
  const market = `/market/${m.id}?part=${part}`
  const company = `${m.asset.name} (${m.asset.symbol})`
  const question = `What is ${p.name} worth?`
  if (!answers(m)) return (
    <div className="worth"><p className="muted">{company}</p><h1>{question}</h1>
      <p>There is no fair answer yet. This market holds {usd(m.valueUsd)}, and with so little money one small purchase changes the price too much. The answer appears at {usd(MIN_HELD)}.</p>
      <div className="row wrap"><LinkButton className="btn main-action" to={market} viewTransition>Go to this market</LinkButton></div></div>
  )
  const end = samples.length - 1
  const found = at === null ? -1 : samples.findLastIndex((s) => s.time <= at)
  const i = found < 0 ? end : found
  const then = i < end ? samples[i] : null
  const share = then?.value ?? p.share
  const whole = !!points[0] && points[0].time <= now - MONTH
  const change = move(p.share, valueAt(points, now - MONTH) ?? p.share, whole)
  const detail = `${usd(p.share * m.assetUsd)} of each ${usd(m.assetUsd)} ${m.asset.symbol} token.`
  const draw = async () => {
    const c = await picture({
      company, question, answer: pct(p.share), of: `of ${m.asset.name}`, detail, move: change, line: samples.map((s) => s.value), brand: BRAND,
      parts: m.parts.map((x) => ({ name: x.name, share: x.share, on: x.index === part })), source: `${IS_TEST ? 'Test money, no real value. ' : ''}Set by traders, ${date(Date.now())}`,
    })
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (blob) setCard({ url: c.toDataURL('image/png'), file: new File([blob], `${question.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()}.png`, { type: 'image/png' }) })
  }
  const canShare = !!card && !!navigator.canShare?.({ files: [card.file] })
  const save = () => {
    const url = URL.createObjectURL(card!.file)
    Object.assign(document.createElement('a'), { href: url, download: card!.file.name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <div className="worth">
      <Problem error={error} />
      <p className="muted">{company}</p>
      <h1>{question}</h1>
      <div className="head">
        <div><p className="worth-answer">{pct(share)} <span>of {m.asset.name}</span></p>
          <p>{then ? `At ${then.label}` : <>{detail} <span className={change.up === null ? '' : change.up ? 'up' : 'down'}>{change.text}</span></>}</p></div>
        <div className="row wrap"><LinkButton className="btn main-action" to={market} viewTransition>Trade this part</LinkButton><Button className="btn" onClick={() => void draw()}>Share as a picture</Button></div>
      </div>
      <p className="hint">{usd(m.valueUsd)} held in this market{IS_TEST ? ', test money' : ''}. The less it holds, the more a single trade moves the answer.</p>
      <section aria-label="The last 30 days">
        <ActivityRibbon key={part} className="marked" data={samples} index={i} onIndexChange={(n) => setAt(n === end ? null : samples[n].time)} onRelease={() => setAt(null)} label={`${p.name}, share of ${m.asset.name}`}
          unit={`of ${m.asset.name}`} formatValue={pct} formatScale={scale} domain={domain} delta={null} color="var(--ink)" width="100%" height={250} marks={events} />
        {events.length > 0 && <p className="hint">The marks show when something was published, not why the price moved. Select one to read it.</p>}
      </section>
      <section><h2>All of {m.asset.name}, split by what traders pay</h2>
        <ul className="worth-parts" data-rows={small || m.parts.length > 6}>{m.parts.map((x) => (
          <li key={x.index} style={{ flexGrow: Math.max(x.share, 0.004) }}><Link to={`/worth/${m.id}?part=${x.index}`} replace preventScrollReset aria-current={x.index === part ? 'true' : undefined} title={`${x.name}, ${pct(x.share)}`}>
            <span className="worth-bar" style={{ background: color(x.index), '--t': `var(--t${Math.min(x.index, 8)})`, '--w': x.share } as CSSProperties}><b>{pct(x.share)}</b></span><span className="worth-name">{x.name}</span></Link></li>
        ))}</ul>
        <p className="hint">Parts are trading units, not legal claims on a company’s business.</p>
      </section>
      <Reality m={m} rows={history!} part={part} />
      <Modal open={!!card} onClose={() => setCard(null)} title="Share as a picture">
        {card && <><img className="worth-picture" src={card.url} width="1200" height="630" alt={`${question} ${pct(p.share)} of ${m.asset.name}.`} />
          <div className="row wrap"><Button className="btn main-action" onClick={save}>Save picture</Button>{canShare && <Button className="btn" onClick={() => void navigator.share({ files: [card.file] }).catch(() => {})}>Share</Button>}</div></>}
      </Modal>
    </div>
  )
}

/** What traders paid for each part before the company's newest results, next to what the company reported. */
function Reality({ m, rows, part }: { m: Market; rows: Row[]; part: number }) {
  const r = useFigures().data?.reports?.[m.asset.key]
  if (!r) return null
  const facts = reported(m.asset.key, m.parts.map((p) => p.name), r)
  const at = Date.parse(r.results) / 1000
  const before = m.createdAt <= at
  return (
    <section><h2>Price against reality</h2>
      <p>{m.asset.name} reported {usd(r.total)} of revenue for the {r.period} to {date(Date.parse(r.ends))}. The results came out on {date(at * 1000)}.{before ? '' : ' This market opened later, so nobody’s expectation was recorded. From the next results on, it stands here too.'}</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Part</th>{before && <th className="n">Expected before results</th>}<th className="n">Now</th><th className="n">Share of revenue</th><th className="n hide-small">Reported</th></tr></thead>
        <tbody>{m.parts.map((p, i) => { const f = facts[i]; return (
          <tr key={p.index} data-on={p.index === part}><td className="strong">{p.name}{f && <span className="small muted line">{f.label}</span>}</td>
            {before && <td className="n">{pct(valueAt(shareHistory(rows, m.id, p.index, m.weights), at))}</td>}<td className="n">{pct(p.share)}</td>
            {f ? <><td className="n">{pct(f.value / r.total)}</td><td className="n hide-small">{usd(f.value)}</td></> : <><td className="n muted">Not reported</td><td className="n muted hide-small">–</td></>}</tr>) })}</tbody>
      </table></div>
      <p className="hint">Revenue is not the same as worth: a young business can be worth a lot before it earns much. “Not reported” means the company gives no figure for this part alone. Source: <a href={r.url} target="_blank" rel="noreferrer">{m.asset.name}’s report to the SEC</a>.</p>
    </section>
  )
}
