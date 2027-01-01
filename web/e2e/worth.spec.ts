// "What is it worth?": the answer, the events on its chart, the other parts and the picture to share.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { at } from './wallet.ts'


const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
const open = async (page: Page, path: string) => {
  await page.route('**/data/news.json', (r) => r.fulfill({ json: { at: ago(0), items: [
    { id: '1', assets: ['TSLA'], title: 'Tesla reported financial results (form 8-K)', publisher: 'SEC filing', url: 'https://www.sec.gov/one', at: ago(3), type: 'filing' },
    { id: '2', assets: ['TSLA'], title: 'A story about robotaxis', publisher: 'Example', url: 'https://example.com/two', at: ago(0.6), type: 'news' },
    { id: '3', assets: ['TSLA'], title: 'Before this market existed', publisher: 'Example', url: 'https://example.com/three', at: ago(25), type: 'news' },
    { id: '4', assets: ['ETH'], title: 'Another company', publisher: 'Example', url: 'https://example.com/four', at: ago(1.8), type: 'news' },
  ] } }))
  await page.goto(at(path))
  await expect(page.locator('.worth-answer')).toBeVisible()
}

test('the market page leads to the question, and the answers agree', async ({ page }) => {
  await open(page, '/worth/0?part=1')
  const name = (await page.locator('.worth-parts [aria-current] .worth-name').innerText()).trim()
  await expect(page.locator('.main h1')).toHaveText(`What is ${name} worth?`)
  const share = (await page.locator('.worth-answer').innerText()).split(' ')[0]
  await page.getByRole('link', { name: 'Trade this part' }).click()
  await expect(page).toHaveURL(at('/market/0?part=1'))
  await expect(page.locator('tr[data-on=true]')).toContainText(share)
  await page.getByRole('link', { name: `What is ${name} worth?` }).click()
  await expect(page).toHaveURL(at('/worth/0?part=1'))
  await expect(page.locator('.worth-answer')).toContainText(share)
})
test('events of this company are marked and lead to their source', async ({ page }) => {
  await open(page, '/worth/0?part=1')
  const marks = page.locator('.activity-ribbon__marks a')
  await expect(marks).toHaveText(['Company results', 'News story'])
  await expect(marks.first()).toHaveAttribute('href', 'https://www.sec.gov/one')
  const boxes = await marks.evaluateAll((a) => a.map((e) => e.getBoundingClientRect()).map((b) => [b.left, b.right]))
  expect(boxes[0][1]).toBeLessThan(boxes[1][0])
  // One ring on the line for each name above it.
  await expect(page.locator('.activity-ribbon__event')).toHaveCount(2)
})
test('the chart tells earlier answers', async ({ page }) => {
  await open(page, '/worth/0?part=1')
  const line = page.locator('.worth .head p').nth(1)
  await expect(line).toContainText('token.')
  await page.getByRole('slider').focus()
  await page.keyboard.press('Home')
  await expect(line).toHaveText(/^At \d/)
  await page.keyboard.press('End')
  await expect(line).toContainText('token.')
})
test('another part is one click away', async ({ page }) => {
  await open(page, '/worth/0?part=1')
  const first = page.locator('.worth-parts a').first()
  const name = (await first.locator('.worth-name').innerText()).trim()
  await first.click()
  await expect(page.locator('.main h1')).toHaveText(`What is ${name} worth?`)
  await expect(page).toHaveURL(at('/worth/0?part=0'))
})
test('the picture can be saved', async ({ page }) => {
  await open(page, '/worth/0?part=1')
  await page.getByRole('button', { name: 'Share as a picture' }).click()
  const box = page.getByRole('dialog', { name: 'Share as a picture' })
  await expect(box.getByRole('img')).toBeVisible()
  const saved = page.waitForEvent('download')
  await box.getByRole('button', { name: 'Save picture' }).click()
  const file = await saved
  expect(file.suggestedFilename()).toMatch(/^what-is-.*-worth\.png$/)
  const png = readFileSync(await file.path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  await page.keyboard.press('Escape')
  await expect(box).toBeHidden()
})
const report = (results: string) => ({ at: ago(0), assets: {}, reports: { TSLA: { ends: '2026-09-30', period: 'quarter', results, url: 'https://www.sec.gov/report', total: 28_046_000_000,
  lines: [{ label: 'Automotive', value: 20_560_000_000 }, { label: 'Energy generation and storage', value: 2_881_000_000 }] } } })
test('price against reality: what traders paid before the results, and what was reported', async ({ page }) => {
  await page.route('**/data/figures.json', (r) => r.fulfill({ json: report(ago(3)) }))
  await open(page, '/worth/0?part=1')
  const table = page.locator('section', { hasText: 'Price against reality' }).last()
  await expect(table.getByRole('columnheader').first()).toBeVisible()
  await expect(table.locator('thead')).toContainText(/expected before results/i)
  const row = (name: string) => table.getByRole('row', { name: new RegExp(`^${name}`) })
  await expect(row('Cars')).toContainText(/Automotive\s*\d+\.\d%\s*\d+\.\d%\s*73\.3%/)
  await expect(row('Energy')).toContainText('10.3%')
  await expect(row('Robotaxi')).toContainText('Not reported')
  await expect(table.getByRole('link', { name: 'Tesla’s report to the SEC' })).toHaveAttribute('href', 'https://www.sec.gov/report')
  // The price before the results is the one the chart had at that moment, not today's.
  const cells = await row('Robotaxi').locator('td').allInnerTexts()
  expect(cells[1]).not.toBe(cells[2])
})
test('price against reality: a market that opened after the results says so', async ({ page }) => {
  await page.route('**/data/figures.json', (r) => r.fulfill({ json: report(ago(60)) }))
  await open(page, '/worth/0?part=1')
  const table = page.locator('section', { hasText: 'Price against reality' }).last()
  await expect(table).toContainText('This market opened later')
  await expect(table.locator('thead')).not.toContainText(/expected/i)
  await page.goto(at('/worth/2')) // Ethereum has no company results
  await expect(page.locator('.worth-answer')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Price against reality' })).toHaveCount(0)
})
test('the weekly report: its figures agree with the answers, and its picture can be saved', async ({ page }) => {
  await page.goto(at('/report'))
  await expect(page.getByRole('heading', { name: 'What the crowd thinks this week' })).toBeVisible()
  const bars = page.locator('.report .worth-parts')
  await expect(bars.first()).toBeVisible()
  const held = (await page.locator('.report > section .head .hint').allInnerTexts()).map((t) => Number(/\$([\d.,]+) held/.exec(t)![1].replace(/,/g, '')))
  expect(held).toEqual([...held].sort((a, b) => b - a))
  expect(Math.min(...held)).toBeGreaterThanOrEqual(50)
  const top = (await page.locator('.report .worth-answer').innerText()).trim()
  const change = (await page.locator('.report .worth-answer + p').innerText()).trim()
  await page.getByRole('button', { name: 'Share as a picture' }).click()
  const box = page.getByRole('dialog', { name: 'Share as a picture' })
  await expect(box.getByRole('img')).toBeVisible()
  const saved = page.waitForEvent('download')
  await box.getByRole('button', { name: 'Save picture' }).click()
  const png = readFileSync(await (await saved).path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  await page.keyboard.press('Escape')
  // The part named on top: its own page gives the same answer and the same change.
  const [, name, company] = /^[\d.]+% (.+)(?:’s|’) share of (.+)$/.exec(top.replace(/\s+/g, ' '))!
  await page.locator('.report > section', { has: page.locator('h2', { hasText: company }) }).getByRole('link', { name }).first().click()
  await expect(page.locator('.main h1')).toHaveText(`What is ${name} worth?`)
  await expect(page.locator('.worth-answer')).toContainText(top.split('%')[0] + '%')
  await expect(page.locator('.worth .head p').nth(1)).toContainText(change)
})
