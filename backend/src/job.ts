// The scheduled job. Collects real data into small files that every visitor shares, and runs the outside risk checks.
//   node backend/src/job.ts [output folder]
// One failing source never stops the others: its previous file is kept, with its original time.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSETS, type AssetKey, type Deployment } from '../../shared/assets.ts'
import { readDex, readFigures, readHistory, readLaunches, readMood } from './facts.ts'
import { sleep } from './http.ts'
import { isUsed, readNews, tidy } from './news.ts'
import { readPrices } from './prices.ts'
import { readReports } from './reports.ts'
import { checkRisk, updateTestPrices, type State } from './risk.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = process.argv[2] ?? join(root, 'web/public/data')
// Both versions by default. With both, the test network's own files go into "test": the site reads them from there.
const networks = (process.env.NETWORK || 'mainnet+testnet').split('+')
const folder = (network: string) => (networks.length > 1 && network !== 'mainnet' ? 'test/' : '')
if (networks.length > 1) delete process.env.RPC_URL // one address cannot serve two networks
mkdirSync(join(out, networks.map(folder).join('')), { recursive: true })

const problems: string[] = []
const log = (s: string) => {
  problems.push(s)
  console.warn('  ! ' + s)
}
const load = <T>(name: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(join(out, name + '.json'), 'utf8'))
  } catch {
    return fallback
  }
}
const save = (name: string, data: unknown) => writeFileSync(join(out, name + '.json'), JSON.stringify(data))
const now = () => new Date().toISOString()
const state = load<State>('state', {})
const HOUR = 3_600_000

const [prices, dex, news] = await Promise.all([readPrices(log), readDex(log), readNews(log)])
for (const a of ASSETS) if (prices[a.key] && dex[a.key]) Object.assign(prices[a.key]!, dex[a.key])
if (Object.keys(prices).length) save('prices', { at: now(), assets: { ...load<any>('prices', {}).assets, ...prices } })
const fresh = new Set(news.map((n) => n.publisher + n.assets[0]))
if (news.length) {
  // Keep the last good headlines of any source that failed this time.
  const old = load<{ items: typeof news }>('news', { items: [] }).items
  save('news', { at: now(), items: tidy([...news, ...old.filter((o) => isUsed(o) && !fresh.has(o.publisher + o.assets[0]))]) })
}
console.log(`Prices ${Object.keys(prices).length}/${ASSETS.length}, headlines ${news.length}`)

for (const [name, read] of [['mood', readMood], ['launches', readLaunches]] as const) {
  if (Date.now() - Date.parse(load<any>(name, { at: 0 }).at) < HOUR) continue
  try {
    save(name, { at: now(), data: await read() })
  } catch (e) {
    log(`${name}: ${(e as Error).message}`)
  }
}
const figures = load<any>('figures', {})
if (Date.now() - (state.figuresAt ?? 0) > 24 * HOUR || !figures.reports) {
  const f = await readFigures(log)
  const r = await readReports(log)
  if (Object.keys(f).length || Object.keys(r).length) {
    save('figures', { at: now(), assets: { ...figures.assets, ...f }, reports: { ...figures.reports, ...r } })
    state.figuresAt = Date.now()
  }
}

// History: the stalest assets first, two per run (all of them when HISTORY=all).
const historyAt = (state.historyAt ??= {})
const stale = ASSETS.map((a) => a.key).filter((k) => Date.now() - (historyAt[k] ?? 0) > 6 * HOUR).sort((a, b) => (historyAt[a] ?? 0) - (historyAt[b] ?? 0))
const history = load<{ at?: string; assets: Partial<Record<AssetKey, [number, number][]>> }>('history', { assets: {} })
for (const k of process.env.HISTORY === 'all' ? stale : stale.slice(0, 2)) {
  try {
    history.assets[k] = await readHistory(k)
    historyAt[k] = Date.now()
    history.at = now()
  } catch (e) {
    log(`History ${k}: ${(e as Error).message}`)
  }
  save('history', history)
  await sleep(13_000)
}

for (const network of networks) {
  const file = join(root, `shared/deployments/${network}.json`)
  if (!existsSync(file)) {
    log(`${network}: shared/deployments/${network}.json is missing`)
    continue
  }
  const dir = folder(network)
  const seen = dir ? load<State>(`${dir}state`, {}) : state
  const note = (s: string) => log(networks.length > 1 ? `${network}: ${s}` : s)
  const d = JSON.parse(readFileSync(file, 'utf8')) as Deployment
  try {
    const moved = await updateTestPrices(d, prices, note)
    const report = await checkRisk(d, seen, note)
    save(`${dir}risk`, report)
    console.log(`Risk check on ${network} done. Test prices updated: ${moved}. Holds started: ${report.walletsHeld.length}. ${report.notes.join(' ')}`)
  } catch (e) {
    note(`Risk check: ${(e as any).shortMessage ?? (e as Error).message}`)
  }
  if (dir) save(`${dir}state`, seen)
}
save('state', state)
save('status', { at: now(), problems })
console.log(problems.length ? `Finished with ${problems.length} problem(s).` : 'Finished without problems.')
