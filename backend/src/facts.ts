// Company figures, price history, market mood and SpaceX launches.
import { ASSETS, type AssetKey } from '../../shared/assets.ts'
import { getJson, sleep } from './http.ts'

export type Figures = { label: string; value: number; period: string; ends: string }[]

/** Latest reported quarter or year from the company's own SEC filings. */
export function pickFigure(facts: any, names: string[], label: string) {
  let best: any
  for (const n of names) {
    for (const x of facts?.['us-gaap']?.[n]?.units?.USD ?? []) {
      const days = x.start ? (Date.parse(x.end) - Date.parse(x.start)) / 86_400_000 : 0
      if (x.start && !(days > 80 && days < 100) && !(days > 350 && days < 380)) continue
      if (!best || x.end > best.end || (x.end === best.end && days && days < best.days)) best = { ...x, days }
    }
  }
  return best ? { label, value: best.val as number, period: best.days > 300 ? 'year' : best.days ? 'quarter' : 'balance', ends: best.end as string } : null
}

export async function readFigures(log: (s: string) => void): Promise<Partial<Record<AssetKey, Figures>>> {
  const out: Partial<Record<AssetKey, Figures>> = {}
  const agent = process.env.SEC_CONTACT ? { 'user-agent': `${process.env.CLIENT_NAME ?? 'market-data-job'} ${process.env.SEC_CONTACT}` } : undefined
  for (const a of ASSETS.filter((x) => x.cik)) {
    try {
      const { facts } = await getJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(a.cik).padStart(10, '0')}.json`, agent)
      const rows = [
        pickFigure(facts, ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'RevenueFromContractWithCustomerIncludingAssessedTax'], 'Revenue'),
        pickFigure(facts, ['NetIncomeLoss', 'ProfitLoss'], 'Net income'),
        pickFigure(facts, ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'], 'Cash'),
      ].filter((x) => x !== null)
      if (rows.length) out[a.key] = rows
    } catch (e) {
      log(`SEC figures ${a.key}: ${(e as Error).message}`)
    }
    await sleep(300)
  }
  return out
}

export type Dex = { change24h?: number; liquidity?: number }
export async function readDex(log: (s: string) => void): Promise<Partial<Record<AssetKey, Dex>>> {
  const out: Partial<Record<AssetKey, Dex>> = {}
  try {
    const rows = await getJson(`https://api.dexscreener.com/tokens/v1/robinhood/${ASSETS.map((a) => a.mainToken).join(',')}`)
    for (const a of ASSETS) {
      const mine = rows.filter((p: any) => p.baseToken?.address?.toLowerCase() === a.mainToken.toLowerCase())
      mine.sort((x: any, y: any) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))
      if (mine[0]) out[a.key] = { change24h: mine[0].priceChange?.h24, liquidity: mine.reduce((s: number, p: any) => s + (p.liquidity?.usd ?? 0), 0) }
    }
  } catch (e) {
    log(`DexScreener: ${(e as Error).message}`)
  }
  return out
}

/** Daily closing prices. GeckoTerminal allows about 5 requests a minute, so only a few assets are refreshed per run. */
export async function readHistory(key: AssetKey): Promise<[number, number][]> {
  const a = ASSETS.find((x) => x.key === key)!
  const base = 'https://api.geckoterminal.com/api/v2/networks/robinhood'
  const pools = await getJson(`${base}/tokens/${a.mainToken}/pools?page=1`)
  const pool = pools.data?.[0]
  if (!pool) throw new Error('no pool found')
  await sleep(13_000)
  const side = pool.relationships.base_token.data.id.toLowerCase().endsWith(a.mainToken.toLowerCase()) ? 'base' : 'quote'
  const d = await getJson(`${base}/pools/${pool.attributes.address}/ohlcv/day?limit=365&currency=usd&token=${side}`)
  return d.data.attributes.ohlcv_list.map((c: number[]) => [c[0], c[4]] as [number, number]).sort((x: number[], y: number[]) => x[0] - y[0])
}

export async function readMood() {
  const d = await getJson('https://api.alternative.me/fng/?limit=1')
  return { value: Number(d.data[0].value), label: String(d.data[0].value_classification), at: new Date(Number(d.data[0].timestamp) * 1000).toISOString() }
}

export async function readLaunches() {
  const d = await getJson('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=6&lsp__name=SpaceX&mode=list')
  return d.results.map((x: any) => ({ name: String(x.name), at: x.net, status: String(x.status?.name ?? ''), place: String(x.location ?? x.pad?.location?.name ?? '') }))
}
