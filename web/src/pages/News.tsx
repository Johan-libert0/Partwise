import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button, Coin, Empty, Note, Skeleton } from '../components/ui.tsx'
import { assetByKey, assets } from '../lib/config.ts'
import { useNews, type News } from '../lib/data.ts'
import { ago } from '../lib/format.ts'

export function NewsList({ items }: { items: News[] }) {
  return (
    <ul className="list news">{items.map((n) => {
      const a = assetByKey(n.assets[0])
      return <li key={n.id} className="row" style={{ alignItems: 'start' }}>{a && <Coin asset={a} />}<div className="grow"><a className="title" href={n.url} target="_blank" rel="noreferrer">{n.title}</a><p className="muted small">{n.publisher} · <time dateTime={n.at}>{ago(Date.parse(n.at))}</time></p></div></li>
    })}</ul>
  )
}
export default function NewsPage() {
  const { data, isPending, isError } = useNews()
  const [query, set] = useSearchParams()
  const [shown, setShown] = useState(20)
  const asset = query.get('asset') ?? ''
  const type = query.get('type') ?? ''
  const pick = (k: string, v: string) => { setShown(20); const q = new URLSearchParams(query); v ? q.set(k, v) : q.delete(k); set(q, { replace: true, preventScrollReset: true }) }
  const items = (data?.items ?? []).filter((n) => (!asset || n.assets.includes(asset as News['assets'][number])) && (!type || n.type === type))
  return (
    <>
      <header className="head"><div><h1>News</h1><p>Headlines from official company sources and SEC filings. Each one opens on the publisher’s own site.</p></div></header>
      <div className="row wrap">
        <select className="input" style={{ width: 'auto' }} aria-label="Company or coin" value={asset} onChange={(e) => pick('asset', e.target.value)}><option value="">All companies and coins</option>{assets.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}</select>
        <select className="input" style={{ width: 'auto' }} aria-label="Kind of news" value={type} onChange={(e) => pick('type', e.target.value)}><option value="">News and filings</option><option value="news">News only</option><option value="filing">Filings only</option></select>
      </div>
      {isPending ? <Skeleton h={420} /> : isError ? <Note>News is not available right now. Trading is not affected.</Note> : (
        <section className="card">{items.length ? <NewsList items={items.slice(0, shown)} /> : <Empty title="No headlines"><p>{type === 'news' && assetByKey(asset)?.cik ? `${assetByKey(asset)!.name} has no news feed we may use, so only its SEC filings are listed.` : 'There is nothing for this choice yet.'}</p></Empty>}{items.length > shown && <Button type="button" className="btn" onClick={() => setShown(shown + 20)}>Show more</Button>}<p className="hint">Updated {ago(Date.parse(data.at))}.</p></section>
      )}
    </>
  )
}
