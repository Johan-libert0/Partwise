// Headlines from official sources only: company investor and press feeds, and the US regulator (SEC).
// We store the headline, publisher, link and time. The article itself stays on the publisher's site.
import { XMLParser } from 'fast-xml-parser'
import { ASSETS, type AssetKey } from '../../shared/assets.ts'
import { get, getJson, sleep } from './http.ts'

export type NewsItem = { id: string; assets: AssetKey[]; title: string; publisher: string; url: string; at: string; type: 'news' | 'filing' }

type Feed = { url: string; publisher: string; asset: AssetKey }
// Left out: Amazon and NVIDIA (non-commercial use only) and PR Newswire (no reuse on other websites without written permission). Terms: docs/TECHNICAL.md.
const FEEDS: Feed[] = [
  { url: 'https://ir.spacex.com/rss/pressrelease.aspx', publisher: 'SpaceX Investor Relations', asset: 'SPCX' },
  { url: 'https://blog.google/rss/', publisher: 'Google', asset: 'GOOGL' },
  { url: 'https://cloudblog.withgoogle.com/rss/', publisher: 'Google Cloud', asset: 'GOOGL' },
  { url: 'https://research.google/blog/rss/', publisher: 'Google Research', asset: 'GOOGL' },
  { url: 'https://deepmind.google/blog/rss.xml', publisher: 'Google DeepMind', asset: 'GOOGL' },
  { url: 'https://blog.ethereum.org/feed.xml', publisher: 'Ethereum Foundation', asset: 'ETH' },
  { url: 'https://bitcoincore.org/en/rss.xml', publisher: 'Bitcoin Core', asset: 'BTC' },
]
/** Also removes the stored headlines of a source that is no longer used. */
export const isUsed = (n: NewsItem) => n.type === 'filing' || FEEDS.some((f) => f.publisher === n.publisher)

// Plain-English names for the item numbers in SEC form 8-K.
const ITEMS: Record<string, string> = {
  '1.01': 'signed a material agreement', '1.02': 'ended a material agreement', '1.05': 'reported a cybersecurity incident',
  '2.01': 'completed a purchase or sale of assets', '2.02': 'reported financial results', '2.03': 'took on a new financial obligation',
  '2.05': 'reported restructuring costs', '3.02': 'sold unregistered shares', '4.01': 'changed its auditor',
  '5.02': 'reported changes in directors or officers', '5.03': 'changed its bylaws', '5.07': 'reported shareholder vote results',
  '7.01': 'released information to investors', '8.01': 'announced a company event',
}
const FORMS: Record<string, string> = {
  '10-K': 'filed its annual report', '10-Q': 'filed its quarterly report', 'DEF 14A': 'filed its shareholder meeting document', '10-K/A': 'amended its annual report', '10-Q/A': 'amended its quarterly report',
}

const text = (x: unknown): string => {
  const raw = typeof x === 'object' && x !== null ? String((x as any)['#text'] ?? '') : String(x ?? '')
  return raw.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"').replace(/&(apos|rsquo|lsquo);/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim()
}
const list = (x: unknown) => (Array.isArray(x) ? x : x ? [x] : [])

export function parseFeed(xml: string, publisher: string, asset: AssetKey): NewsItem[] {
  const d = new XMLParser({ ignoreAttributes: false, processEntities: false }).parse(xml)
  const rows = list(d.rss?.channel?.item ?? d['rdf:RDF']?.item ?? d.feed?.entry)
  const out: NewsItem[] = []
  for (const r of rows) {
    const links = list(r.link)
    const href = links.map((l: any) => (typeof l === 'string' ? l : l['@_rel'] && l['@_rel'] !== 'alternate' ? '' : l['@_href'] ?? l['#text'])).find(Boolean)
    const at = new Date(text(r.pubDate ?? r.published ?? r.updated ?? r['dc:date']))
    const url = safeUrl(text(href ?? r.guid))
    const title = text(r.title).slice(0, 220)
    if (title && url && !Number.isNaN(at.getTime())) out.push({ id: url, assets: [asset], title, publisher, url, at: at.toISOString(), type: 'news' })
  }
  return out
}
/** Only ordinary web links ever reach the site. */
export function safeUrl(u: string): string | null {
  try {
    const x = new URL(u)
    if (x.protocol === 'http:') x.protocol = 'https:'
    return x.protocol === 'https:' ? x.href : null
  } catch {
    return null
  }
}

export function parseFilings(d: any, asset: AssetKey, name: string, cik: number): NewsItem[] {
  const f = d.filings?.recent
  const out: NewsItem[] = []
  for (let i = 0; i < Math.min(f?.form?.length ?? 0, 400) && out.length < 12; i++) {
    const form: string = f.form[i]
    let what = FORMS[form]
    if (form === '8-K') {
      const codes = String(f.items?.[i] ?? '').split(',').filter((c) => ITEMS[c])
      what = codes.length ? codes.slice(0, 2).map((c) => ITEMS[c]).join(' and ') : 'filed a current report'
    }
    if (!what) continue
    const acc = String(f.accessionNumber[i])
    const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replaceAll('-', '')}/${encodeURIComponent(f.primaryDocument[i])}`
    out.push({ id: acc, assets: [asset], title: `${name} ${what} (form ${form})`, publisher: 'SEC filing', url, at: new Date(f.acceptanceDateTime[i]).toISOString(), type: 'filing' })
  }
  return out
}

export async function readNews(log: (s: string) => void): Promise<NewsItem[]> {
  const all: NewsItem[] = []
  await Promise.all(FEEDS.map(async (f) => {
    try {
      all.push(...parseFeed(await (await get(f.url)).text(), f.publisher, f.asset))
    } catch (e) {
      log(`News ${f.publisher}: ${(e as Error).message}`)
    }
  }))
  // The SEC allows 10 requests a second. We make one every 250 ms and give a contact address if one is set.
  const agent = process.env.SEC_CONTACT ? { 'user-agent': `${process.env.CLIENT_NAME ?? 'market-data-job'} ${process.env.SEC_CONTACT}` } : undefined
  for (const a of ASSETS.filter((x) => x.cik)) {
    try {
      all.push(...parseFilings(await getJson(`https://data.sec.gov/submissions/CIK${String(a.cik).padStart(10, '0')}.json`, agent), a.key, a.name, a.cik!))
    } catch (e) {
      log(`SEC ${a.key}: ${(e as Error).message}`)
    }
    await sleep(250)
  }
  return tidy(all)
}
/** Newest first, no repeated links or headlines, at most 15 from each source, so a busy blog cannot push out the filings. */
export function tidy(items: NewsItem[], now = Date.now()): NewsItem[] {
  const seen = new Set<string>()
  const count: Record<string, number> = {}
  return items
    .filter((x) => new Date(x.at).getTime() <= now + 3_600_000)
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((x) => {
      const keys = x.type === 'news' ? [x.id, `${x.assets[0]} ${x.title.toLowerCase()}`] : [x.id]
      if (keys.some((k) => seen.has(k))) return false
      keys.forEach((k) => seen.add(k))
      const source = `${x.assets[0]} ${x.publisher}`
      return (count[source] = (count[source] ?? 0) + 1) <= 15
    })
}
