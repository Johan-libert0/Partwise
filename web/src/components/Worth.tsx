// Shared by "What is it worth?" and the weekly report: the bar of a whole token, and the picture to share.
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import type { Market } from '../lib/data.ts'
import { pct } from '../lib/format.ts'
import { Button, color, Modal } from './ui.tsx'

/** One token split by what traders pay. Each part leads to its own question. `part` is the one being read. */
export const PartsBar = ({ m, part, rows }: { m: Market; part?: number; rows: boolean }) => (
  <ul className="worth-parts" data-rows={rows}>{m.parts.map((x) => (
    <li key={x.index} style={{ flexGrow: Math.max(x.share, 0.004) }}><Link to={`/worth/${m.id}?part=${x.index}`} replace={part !== undefined} preventScrollReset={part !== undefined} aria-current={x.index === part ? 'true' : undefined} title={`${x.name}, ${pct(x.share)}`}>
      <span className="worth-bar" style={{ background: color(x.index), '--t': `var(--t${Math.min(x.index, 8)})`, '--w': x.share } as CSSProperties}><b>{pct(x.share)}</b></span><span className="worth-name">{x.name}</span></Link></li>
  ))}</ul>
)

/** The button, and the window with the finished picture. It is drawn on the reader's own device. */
export function SharePicture({ draw, name, alt }: { draw: () => Promise<HTMLCanvasElement>; name: string; alt: string }) {
  const [card, setCard] = useState<{ url: string; file: File } | null>(null)
  const make = async () => {
    const c = await draw()
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (blob) setCard({ url: c.toDataURL('image/png'), file: new File([blob], `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()}.png`, { type: 'image/png' }) })
  }
  const canShare = !!card && !!navigator.canShare?.({ files: [card.file] })
  const save = () => {
    const url = URL.createObjectURL(card!.file)
    Object.assign(document.createElement('a'), { href: url, download: card!.file.name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <>
      <Button className="btn" onClick={() => void make()}>Share as a picture</Button>
      <Modal open={!!card} onClose={() => setCard(null)} title="Share as a picture">
        {card && <><img className="worth-picture" src={card.url} width="1200" height="630" alt={alt} />
          <div className="row wrap"><Button className="btn main-action" onClick={save}>Save picture</Button>{canShare && <Button className="btn" onClick={() => void navigator.share({ files: [card.file] }).catch(() => {})}>Share</Button>}</div></>}
      </Modal>
    </>
  )
}
