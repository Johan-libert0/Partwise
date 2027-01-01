// What a company reported for each line of its business, from the data file inside its own quarterly or annual report (SEC).
import { ASSETS, type AssetKey } from '../../shared/assets.ts'
import { LINES, type Line, type Report } from '../../shared/segments.ts'
import { get, getJson, sleep } from './http.ts'

const REVENUE = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'RevenueFromContractWithCustomerIncludingAssessedTax']
const DAY = 86_400_000
type Dim = { axis: string; member: string }
const plain = (s: string) => s.trim().split(':').pop()!

/** Newest quarterly or annual report, and when its results were first published. */
export function newestReport(f: any, cik: number): { url: string; page: string; results: string; form: string } | null {
  const i = (f?.form ?? []).findIndex((x: string) => x === '10-Q' || x === '10-K')
  if (i < 0) return null
  const filed = Date.parse(f.acceptanceDateTime[i])
  const ends = Date.parse(f.reportDate[i])
  // Results usually come out in a form 8-K (item 2.02) before the full report.
  const k = f.form.findIndex((x: string, j: number) => x === '8-K' && String(f.items?.[j] ?? '').split(',').includes('2.02') && Date.parse(f.acceptanceDateTime[j]) <= filed + DAY && Date.parse(f.acceptanceDateTime[j]) > ends)
  const page = `https://www.sec.gov/Archives/edgar/data/${cik}/${String(f.accessionNumber[i]).replaceAll('-', '')}/${encodeURIComponent(f.primaryDocument[i])}`
  return { page, url: page.replace(/\.htm$/, '_htm.xml'), results: new Date(k < 0 ? filed : Math.min(filed, Date.parse(f.acceptanceDateTime[k]))).toISOString(), form: f.form[i] }
}

/** Revenue of the whole company and of each line we know, for the period the report is about. */
export function readLines(xml: string, lines: Line[], year: boolean): Omit<Report, 'results' | 'url'> | null {
  const ends = xml.match(/DocumentPeriodEndDate[^>]*>([^<]+)</)?.[1].trim()
  if (!ends) return null
  const periods = new Map<string, Dim[]>()
  for (const [, id, body] of xml.matchAll(/<(?:\w+:)?context id="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g)) {
    const start = body.match(/startDate>([^<]+)</)?.[1]
    if (!start || body.match(/endDate>([^<]+)</)?.[1].trim() !== ends || /typedMember/.test(body)) continue
    const days = (Date.parse(ends) - Date.parse(start)) / DAY
    if (year ? days < 350 || days > 380 : days < 80 || days > 100) continue
    periods.set(id, [...body.matchAll(/explicitMember dimension="([^"]+)"[^>]*>([^<]+)</g)].map((m) => ({ axis: plain(m[1]), member: plain(m[2]) })))
  }
  const facts = [...xml.matchAll(/<[\w-]+:(\w+)\s([^>]*)>(-?\d+(?:\.\d+)?)</g)].flatMap(([, name, attributes, value]) => {
    const dims = REVENUE.includes(name) && periods.get(attributes.match(/contextRef="([^"]+)"/)?.[1] ?? '')
    return dims ? [{ name, dims, value: Number(value) }] : []
  })
  const total = REVENUE.map((n) => facts.find((f) => f.name === n && f.dims.length === 0)).find(Boolean)?.value
  if (!total) return null
  // A figure for a line may also name the group it belongs to, but nothing that narrows it down further.
  const only = (dims: Dim[], member: string) => dims.some((d) => d.member === member) && dims.every((d) => d.member === member || d.member === 'StreamingMember' || ['ConsolidationItemsAxis', 'StatementBusinessSegmentsAxis'].includes(d.axis))
  const found = lines.flatMap((l) => {
    const values = l.members.flatMap((m) => facts.find((f) => only(f.dims, m))?.value ?? [])
    return values.length === l.members.length ? [{ label: l.label, value: values.reduce((s, v) => s + v, 0) }] : []
  })
  return { ends, period: year ? 'year' : 'quarter', total, lines: found }
}

export async function readReports(log: (s: string) => void): Promise<Partial<Record<AssetKey, Report>>> {
  const out: Partial<Record<AssetKey, Report>> = {}
  const agent = process.env.SEC_CONTACT ? { 'user-agent': `${process.env.CLIENT_NAME ?? 'market-data-job'} ${process.env.SEC_CONTACT}` } : undefined
  for (const a of ASSETS.filter((x) => x.cik && LINES[x.key])) {
    try {
      const d = await getJson(`https://data.sec.gov/submissions/CIK${String(a.cik).padStart(10, '0')}.json`, agent)
      const r = newestReport(d.filings?.recent, a.cik!)
      if (!r) throw new Error('no report found')
      await sleep(250)
      const read = readLines(await (await get(r.url, agent)).text(), LINES[a.key]!, r.form === '10-K')
      if (!read) throw new Error('no revenue found in the report')
      out[a.key] = { ...read, results: r.results, url: r.page }
    } catch (e) {
      log(`SEC report ${a.key}: ${(e as Error).message}`)
    }
    await sleep(250)
  }
  return out
}
