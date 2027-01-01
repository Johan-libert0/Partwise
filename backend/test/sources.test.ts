import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickFigure } from '../src/facts.ts'
import { isUsed, parseFeed, parseFilings, safeUrl, tidy, type NewsItem } from '../src/news.ts'
import { newestReport, readLines } from '../src/reports.ts'
import { isSerious } from '../src/risk.ts'
import { LINES, reported } from '../../shared/segments.ts'

test('reads RSS and cleans up the text', () => {
  const [a, ...rest] = parseFeed(`<rss><channel><item><title><![CDATA[Results &amp; <b>outlook</b> &#8217;26]]></title><link>http://example.com/a</link><pubDate>Wed, 30 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>No link</title><pubDate>Wed, 30 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Bad date</title><link>https://example.com/b</link><pubDate>soon</pubDate></item>
    <item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Wed, 30 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`, 'Example', 'TSLA')
  assert.equal(rest.length, 0)
  assert.equal(a.title, 'Results & outlook ’26')
  assert.equal(a.url, 'https://example.com/a')
  assert.equal(a.at, '2026-12-30T10:00:00.000Z')
})
test('reads Atom and picks the public link', () => {
  const [a] = parseFeed('<feed><entry><title type="html">Upgrade</title><link rel="self" href="https://example.com/self"/><link rel="alternate" href="https://example.com/post"/><updated>2026-12-01T00:00:00Z</updated></entry></feed>', 'Example', 'ETH')
  assert.equal(a.url, 'https://example.com/post')
})
test('only web links pass', () => {
  assert.equal(safeUrl('data:text/html,x'), null)
  assert.equal(safeUrl('not a link'), null)
  assert.equal(safeUrl('https://sec.gov/x'), 'https://sec.gov/x')
})
test('names SEC filings in plain words', () => {
  const rows = parseFilings({ filings: { recent: {
    form: ['8-K', '4', '10-Q', '8-K'], items: ['2.02,9.01', '', '', '9.01'], accessionNumber: ['0001-26-1', '0001-26-2', '0001-26-3', '0001-26-4'],
    primaryDocument: ['a.htm', 'b.htm', 'c d.htm', 'e.htm'], acceptanceDateTime: Array(4).fill('2026-10-21T20:00:00.000Z'),
  } } }, 'TSLA', 'Tesla', 1318605)
  assert.deepEqual(rows.map((r) => r.title), ['Tesla reported financial results (form 8-K)', 'Tesla filed its quarterly report (form 10-Q)', 'Tesla filed a current report (form 8-K)'])
  assert.equal(rows[1].url, 'https://www.sec.gov/Archives/edgar/data/1318605/0001263/c%20d.htm')
})
test('news is newest first, without repeats, future dates or floods', () => {
  const now = Date.parse('2026-12-30T00:00:00Z')
  const item = (id: string, at: string): NewsItem => ({ id, assets: ['NVDA'], title: id, publisher: 'x', url: 'https://x.y', at, type: 'news' })
  const many = Array.from({ length: 40 }, (_, i) => item(`n${i}`, `2026-11-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`))
  const out = tidy([item('old', '2026-01-01T00:00:00.000Z'), item('new', '2026-12-29T00:00:00.000Z'), item('new', '2026-12-29T00:00:00.000Z'), item('future', '2027-02-01T00:00:00.000Z'), ...many], now)
  assert.equal(out[0].id, 'new')
  assert.equal(out.length, 15)
  assert.ok(!out.some((x) => x.id === 'future'))
})
test('the same story from two sources appears once, and filings with equal names all stay', () => {
  const at = '2026-12-01T00:00:00.000Z'
  const row = (id: string, publisher: string, type: NewsItem['type']): NewsItem => ({ id, assets: ['NVDA'], title: 'Same words', publisher, url: 'https://x.y', at, type })
  assert.deepEqual(tidy([row('a', 'Newsroom', 'news'), row('b', 'Blog', 'news'), row('c', 'SEC filing', 'filing'), row('d', 'SEC filing', 'filing')]).map((x) => x.id), ['a', 'c', 'd'])
})
test('stored headlines of a source that is no longer used disappear', () => {
  const row = (publisher: string, type: NewsItem['type']): NewsItem => ({ id: 'a', assets: ['NVDA'], title: 'x', publisher, url: 'https://x.y', at: '2026-12-01T00:00:00.000Z', type })
  assert.ok(!isUsed(row('NVIDIA Newsroom', 'news')))
  assert.ok(isUsed(row('SpaceX Investor Relations', 'news')))
  assert.ok(isUsed(row('SEC filing', 'filing')))
})
test('company figures: newest period, quarter preferred over year', () => {
  const facts = { 'us-gaap': { Revenues: { units: { USD: [
    { start: '2025-10-01', end: '2026-09-30', val: 400 }, { start: '2026-07-01', end: '2026-09-30', val: 100 },
    { start: '2026-04-01', end: '2026-06-30', val: 90 }, { start: '2026-01-01', end: '2026-09-30', val: 280 }] } } } }
  assert.deepEqual(pickFigure(facts, ['Missing', 'Revenues'], 'Revenue'), { label: 'Revenue', value: 100, period: 'quarter', ends: '2026-09-30' })
  assert.equal(pickFigure({}, ['Revenues'], 'Revenue'), null)
})
test('only serious findings can hold a wallet', () => {
  assert.equal(isSerious({ stealing_attack: '1' }), true)
  assert.equal(isSerious({ sanctioned: '0', mixer: '1', fake_kyc: '1' }), false)
  assert.equal(isSerious(undefined), false)
})
const part = (id: string, dims: string, start = '2026-07-01') => `<context id="${id}"><entity><segment>${dims}</segment></entity><period><startDate>${start}</startDate><endDate>2026-09-30</endDate></period></context>`
const dim = (axis: string, member: string) => `<xbrldi:explicitMember dimension="srt:${axis}">tsla:${member}</xbrldi:explicitMember>`
const fact = (id: string, v: number, name = 'Revenues') => `<us-gaap:${name} contextRef="${id}" decimals="-6" id="f" unitRef="usd">${v}</us-gaap:${name}>`
test('company reports: revenue for each line, for this quarter only', () => {
  const xml = `<dei:DocumentPeriodEndDate contextRef="a" id="x">2026-09-30</dei:DocumentPeriodEndDate>${part('a', '')}${part('y', '', '2026-01-01')}${part('c', dim('ProductOrServiceAxis', 'AutomotiveRevenuesMember'))}
    ${part('cy', dim('ProductOrServiceAxis', 'AutomotiveRevenuesMember'), '2026-01-01')}${part('e', dim('ProductOrServiceAxis', 'EnergyGenerationAndStorageMember') + dim('StatementGeographicalAxis', 'US'))}
    ${fact('y', 900)}${fact('a', 300)}${fact('cy', 700)}${fact('c', 200)}${fact('e', 50)}${fact('c', 150, 'CostOfRevenue')}`
  // Energy is only given for one country here, so it is left out rather than shown too low.
  assert.deepEqual(readLines(xml, LINES.TSLA!, false), { ends: '2026-09-30', period: 'quarter', total: 300, lines: [{ label: 'Automotive', value: 200 }] })
  assert.equal(readLines('<xbrl/>', LINES.TSLA!, false), null)
})
test('company reports: results count from the first announcement', () => {
  const f = { form: ['8-K', '10-Q', '8-K', '8-K'], items: ['5.02', '', '2.02,9.01', '2.02'], reportDate: ['2026-11-01', '2026-09-30', '2026-10-21', '2026-07-20'], accessionNumber: ['1', '0-2', '3', '4'],
    primaryDocument: ['a.htm', 'q.htm', 'c.htm', 'd.htm'], acceptanceDateTime: ['2026-11-01T20:00:00.000Z', '2026-10-22T00:12:41.000Z', '2026-10-21T20:41:42.000Z', '2026-07-20T20:00:00.000Z'] }
  assert.deepEqual(newestReport(f, 7), { page: 'https://www.sec.gov/Archives/edgar/data/7/02/q.htm', url: 'https://www.sec.gov/Archives/edgar/data/7/02/q_htm.xml', results: '2026-10-21T20:41:42.000Z', form: '10-Q' })
  assert.equal(newestReport({ form: ['4'] }, 7), null)
})
test('parts get a reported figure only when it is clearly theirs', () => {
  const r = { ends: '', period: 'quarter' as const, results: '', url: '', total: 100, lines: [{ label: 'Automotive', value: 70 }, { label: 'Energy generation and storage', value: 10 }, { label: 'Services and other', value: 20 }] }
  const labels = (names: string[]) => reported('TSLA', names, r).map((x) => x && `${x.label} ${x.value}`)
  assert.deepEqual(labels(['Cars', 'Robotaxi', 'Energy', 'Everything else']), ['Automotive 70', null, 'Energy generation and storage 10', null])
  assert.deepEqual(labels(['Cars', 'Energy', 'Everything else']), ['Automotive 70', 'Energy generation and storage 10', 'All other revenue 20'])
  assert.deepEqual(labels(['Cars in China', 'Cars elsewhere']), [null, null])
  assert.deepEqual(labels(['Carsharing', 'Cars and energy']), [null, null])
  assert.deepEqual(reported('ETH', ['Staking'], r), [null])
})
