// Version 2.0: real tokens, real prices, real USDG and the real KyberSwap, on a private copy of the real network.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createPublicClient, encodeFunctionData, erc20Abi, http, parseEther, type Address, type Hex } from 'viem'
import { hubAbi } from '../../shared/abi.ts'
import { KYBER, REAL, type Deployment } from '../../shared/assets.ts'
import { mainnet } from '../../shared/chains.ts'
import { addWallet, PRACTICE } from './wallet.ts'

test.describe.configure({ mode: 'serial', timeout: 240_000 })
const D = JSON.parse(readFileSync(new URL('../../shared/deployments/practice.json', import.meta.url), 'utf8')) as Deployment
const pub = createPublicClient({ chain: mainnet, transport: http('http://127.0.0.1:8545'), pollingInterval: 50 })
const rpc = (method: string, params: unknown[] = []) => pub.request({ method, params } as never) as Promise<any>
const [OWNER, MAKER, BUYER, STOCKS] = PRACTICE as readonly Address[]
const hub = { address: D.hub, abi: hubAbi } as const
const later = async (seconds: number) => { await rpc('evm_increaseTime', [seconds]); await rpc('evm_mine') }
const part = async (id: number, i: number, who: Address) => pub.readContract({ address: (await pub.readContract({ ...hub, functionName: 'getMarket', args: [BigInt(id)] })).parts[i], abi: erc20Abi, functionName: 'balanceOf', args: [who] })
const holds = (token: Address, who: Address) => pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [who] })
const TSLA = D.assets.find((a) => a.key === 'TSLA')!.token
const done = (page: Page, title: string) => expect(page.locator('.job[data-phase="done"]', { hasText: title }).last()).toBeVisible({ timeout: 40_000 })
const act = (page: Page, name: string | RegExp) => page.locator('aside.card button.btn.wide').filter({ hasText: typeof name === 'string' ? new RegExp(`^${name}$`) : name })
const open = async (page: Page, path: string, who: Address) => { await addWallet(page, who, { chainId: 4663 }); await page.goto(path) }
/** KyberSwap answers this Firefox only 4 times a minute, so each test there starts with a full allowance. */
const calm = (name: string) => (name === 'firefox' ? new Promise((r) => setTimeout(r, 61_000)) : null)
async function raw(from: Address, to: Address, data: Hex) {
  const r = await pub.waitForTransactionReceipt({ hash: await rpc('eth_sendTransaction', [{ from, to, data }]) })
  if (r.status !== 'success') throw new Error('failed')
}

let snapshot = ''
test.beforeAll(async () => {
  // The copy fetches whatever it has not seen yet from the real network, one item at a time: about 7 seconds for a new wallet,
  // against 0.6 on the real network itself. Reading the balances here keeps that wait out of the tests.
  await Promise.all(PRACTICE.flatMap((who) => [REAL.dollars, ...D.assets.map((a) => a.token)].map((t) => holds(t, who as Address))))
  snapshot = await rpc('evm_snapshot')
})
test.afterAll(async () => { await rpc('evm_revert', [snapshot]) })

async function makeMarket(page: Page, asset: string, title: string, amount: string, names: [string, string][]) {
  await page.getByLabel('Token to split').selectOption({ label: (await page.locator('#c-asset option', { hasText: `(${asset})` }).textContent())! })
  await page.getByLabel('Market name').fill(title)
  for (const [i, [name, symbol]] of names.entries()) {
    await page.getByLabel(`Part ${i + 1} name`).fill(name)
    await page.getByLabel('Symbol').nth(i).fill(symbol)
  }
  await page.getByLabel('Deposit', { exact: true }).fill(amount)
}

test('nothing on the real site speaks of test money, and the risks are stated', async ({ page }) => {
  const outside = new Set<string>()
  page.on('request', (r) => outside.add(new URL(r.url()).host))
  for (const path of ['/', '/markets', '/portfolio', '/activity', '/create', '/news', '/report', '/leaderboard', '/contest', '/proof', '/help']) {
    await page.goto(path)
    await expect(page.locator('h1')).toBeVisible()
    await page.waitForTimeout(400)
    await page.addStyleTag({ content: '.money { display: none !important; }' }) // the switch itself may say it
    expect(await page.locator('body').innerText(), path).not.toMatch(/test (money|dollar|network|ETH|token)|testnet|tUSD|practice|Netflix|NFLX/i)
    await expect(page.locator('footer').first()).toContainText('The contracts are not audited. Only use money you can afford to lose.')
  }
  await page.goto('/test-money')
  await expect(page.getByText('This page does not exist')).toBeVisible()
  await page.goto('/help')
  await expect(page.getByText('$10.00')).toBeVisible()
  await expect(page.getByText('$200.00')).toBeVisible()
  expect([...outside].filter((h) => !h.startsWith('127.0.0.1')), 'no other host is contacted').toEqual([])
})
test('a person opens an ETH market with their own money', async ({ page }) => {
  await open(page, '/create', MAKER)
  await makeMarket(page, 'ETH', 'Ether in two', '0.02', [['Store of value', 'store'], ['Network use', 'use']])
  await expect(page.getByText(/Over your deposit limit/)).toBeVisible() // $10 for one wallet
  await page.getByLabel('Deposit', { exact: true }).fill('0.005')
  await expect(page.getByText(/not a US person/)).toHaveCount(0) // ETH is not a Stock Token
  await page.getByRole('main').getByRole('button', { name: 'Create market' }).click()
  await expect(page).toHaveURL(/\/market\/0$/, { timeout: 40_000 })
  await expect(page.getByRole('heading', { name: 'Ether in two' })).toBeVisible()
})
test('buy with USDG, then sell back to USDG, through the real exchange', async ({ page, browserName }) => {
  await calm(browserName)
  await open(page, '/market/0', BUYER)
  await page.getByRole('button', { name: 'USDG', exact: true }).click()
  await page.locator('#t-amount').fill('2')
  await expect(act(page, 'Buy STORE')).toBeEnabled()
  const had = await holds(REAL.dollars, BUYER)
  await act(page, 'Buy STORE').click()
  await done(page, 'Buy STORE')
  expect(await holds(REAL.dollars, BUYER)).toBe(had - 2_000_000n)
  expect(await part(0, 0, BUYER)).toBeGreaterThan(0n)
  await calm(browserName)
  await later(70)
  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByRole('button', { name: /^Max / }).click()
  await expect(act(page, 'Sell STORE')).toBeEnabled({ timeout: 20_000 })
  await act(page, 'Sell STORE').click()
  await done(page, 'Sell STORE')
  const back = Number((await holds(REAL.dollars, BUYER)) - had + 2_000_000n) / 1e6
  expect(back).toBeGreaterThan(1.9)
  expect(back).toBeLessThan(2.01)
  expect(await part(0, 0, BUYER)).toBe(0n)
  for (const t of [REAL.dollars, D.weth]) expect(await holds(t, D.zap), 'nothing stays behind').toBe(0n)
  expect(await pub.readContract({ ...hub, functionName: 'ticketCount' })).toBe(0n)
})
test('a Stock Token market asks about the country once, only when money goes in', async ({ page }) => {
  // Real Tesla tokens, bought with USDG at the real exchange.
  const q = await (await fetch(`${KYBER}/routes?tokenIn=${REAL.dollars}&tokenOut=${TSLA}&amountIn=15000000`)).json()
  const b = await (await fetch(`${KYBER}/route/build`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ routeSummary: q.data.routeSummary, sender: STOCKS, recipient: STOCKS, slippageTolerance: 200 }) })).json()
  await raw(STOCKS, REAL.dollars, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [REAL.exchange, 15_000_000n] }))
  await raw(STOCKS, REAL.exchange, b.data.data)
  await open(page, '/create', STOCKS)
  await makeMarket(page, 'TSLA', 'Tesla in two', '0.015', [['Cars', 'cars'], ['Robots', 'bots']])
  const create = page.getByRole('main').getByRole('button', { name: 'Create market' })
  await expect(create).toBeDisabled()
  await page.getByRole('checkbox', { name: /not a US person/ }).check()
  await create.click()
  await expect(page).toHaveURL(/\/market\/1$/, { timeout: 40_000 })
  await expect(page.getByRole('checkbox', { name: /not a US person/ })).toBeChecked() // remembered

  await later(70)
  await page.getByRole('checkbox', { name: /not a US person/ }).uncheck()
  await page.getByRole('button', { name: 'Fund', exact: true }).click()
  await expect(act(page, 'Add funds')).toBeDisabled()
  await page.getByRole('button', { name: 'Remove funds' }).first().click()
  await expect(act(page, 'Remove funds')).toBeEnabled({ timeout: 20_000 }) // taking money out never asks
})
test('buy a Tesla part with USDG and get USDG back', async ({ page, browserName }) => {
  await calm(browserName)
  await open(page, '/market/1', BUYER)
  await page.getByRole('button', { name: 'USDG', exact: true }).click()
  await page.getByRole('button', { name: 'Enter an amount of CARS instead' }).click()
  await page.locator('#t-amount').fill('0.5')
  await expect(page.getByText(/not a US person/)).toBeVisible()
  await expect(page.locator('.lines dd.strong').first()).toContainText('CARS')
  await expect(act(page, 'Buy CARS')).toBeDisabled()
  await page.getByRole('checkbox', { name: /not a US person/ }).check()
  await act(page, 'Buy CARS').click()
  await done(page, 'Buy CARS')
  const got = Number(await part(1, 0, BUYER)) / 1e18
  expect(got).toBeGreaterThan(0.48)
  expect(got).toBeLessThan(0.52)
  await calm(browserName)
  await later(70)
  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByRole('button', { name: /^Max / }).click()
  const before = await holds(REAL.dollars, BUYER)
  await expect(act(page, 'Sell CARS')).toBeEnabled({ timeout: 20_000 })
  await act(page, 'Sell CARS').click()
  await done(page, 'Sell CARS')
  expect(await holds(REAL.dollars, BUYER)).toBeGreaterThan(before)
  expect(await holds(TSLA, D.zap)).toBe(0n)
})
test('when the exchange is down it says so, and trading with the token still works', async ({ page }) => {
  await page.route('https://aggregator-api.kyberswap.com/**', (r) => r.abort())
  await open(page, '/market/0', BUYER)
  await page.getByRole('button', { name: 'USDG', exact: true }).click()
  await page.locator('#t-amount').fill('1')
  await expect(page.getByText('The dollar exchange is busy or not answering.')).toBeVisible({ timeout: 20_000 })
  await expect(act(page, 'Buy STORE')).toBeDisabled()
  await page.getByRole('button', { name: 'ETH', exact: true }).click()
  await page.locator('#t-amount').fill('0.0006')
  await act(page, 'Buy STORE').click()
  await done(page, 'Buy STORE')
})
test('one missed answer from the exchange repairs itself', async ({ page, browserName }) => {
  await calm(browserName)
  let misses = 0
  await page.route('**/routes?**', (r) => (misses++ < 2 ? r.abort() : r.continue())) // the first try and its quick repeat fail
  await open(page, '/market/0', BUYER)
  await page.getByRole('button', { name: 'USDG', exact: true }).click()
  await page.locator('#t-amount').fill('1')
  await expect(page.getByText('The dollar exchange is busy or not answering.')).toBeVisible({ timeout: 20_000 })
  await expect(act(page, 'Buy STORE')).toBeEnabled({ timeout: 60_000 }) // without touching anything
  await expect(page.getByText('The dollar exchange is busy or not answering.')).toBeHidden()
})
test('a cheating exchange cannot take more than the limit the person set', async ({ page, browserName }) => {
  await calm(browserName)
  // The order is tampered with on its way back: the swapped money would go to a stranger.
  await page.route('**/route/build', async (r) => {
    const body = { ...r.request().postDataJSON(), recipient: OWNER }
    await r.fulfill({ response: await r.fetch({ postData: JSON.stringify(body) }) })
  })
  await open(page, '/market/0', BUYER)
  await page.getByRole('button', { name: 'USDG', exact: true }).click()
  await page.locator('#t-amount').fill('1')
  const [mine, theirs] = [await holds(REAL.dollars, BUYER), await holds(D.weth, OWNER)]
  await act(page, 'Buy STORE').click()
  await expect(page.locator('.job[data-phase="failed"]')).toContainText('Nothing was spent', { timeout: 40_000 })
  expect(await holds(REAL.dollars, BUYER)).toBe(mine)
  expect(await holds(D.weth, OWNER)).toBe(theirs)
})
test('the $10 limit holds, full sets always come back, and the owner wallet is in control', async ({ page, browser }) => {
  await open(page, '/market/0', MAKER)
  await page.getByRole('button', { name: 'Full sets' }).click()
  await page.locator('#s-amount').fill('0.004')
  await expect(page.getByText(/Over your deposit limit/)).toBeVisible()
  await page.locator('#s-amount').fill('0.0005')
  await act(page, 'Split ETH').click()
  await done(page, 'Split ETH')
  await later(70)
  await page.getByRole('button', { name: 'Join and withdraw' }).click()
  await page.locator('#s-amount').fill('0.0005')
  await expect(act(page, 'Withdraw ETH')).toBeEnabled({ timeout: 20_000 })
  const before = await pub.getBalance({ address: MAKER })
  await act(page, 'Withdraw ETH').click()
  await done(page, 'Withdraw ETH')
  expect(await pub.getBalance({ address: MAKER })).toBeGreaterThan(before + parseEther('0.00045'))
  const owner = await (await browser.newContext()).newPage()
  await open(owner, '/admin', OWNER)
  await owner.getByRole('button', { name: 'Stop deposits' }).click()
  await done(owner, 'Stop deposits')
  expect(await pub.readContract({ ...hub, functionName: 'depositsPaused' })).toBe(true)
  await owner.close()
})
test('the proof page matches the real tokens in the contract, and a small market gives no answer', async ({ page }) => {
  await page.goto('/proof')
  await expect(page.getByRole('heading', { name: 'Everything is fully backed' })).toBeVisible({ timeout: 40_000 })
  const row = page.locator('section', { hasText: 'Tokens in the contract' }).getByRole('row', { name: /^Tesla/ })
  const held = Number(await holds(TSLA, D.hub)) / 1e18
  await expect(row.locator('td').nth(1)).toHaveText(new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(held))
  await expect(row.locator('td').nth(3)).toHaveText('100.0%')
  await expect(row.getByRole('link')).toHaveAttribute('href', new RegExp(`/token/${TSLA}$`, 'i'))
  await page.goto('/worth/1')
  await expect(page.getByRole('heading', { name: 'What is Cars worth?' })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('There is no fair answer yet.')).toBeVisible()
  await page.goto('/report')
  await expect(page.getByRole('heading', { name: 'No report yet' })).toBeVisible({ timeout: 40_000 })
  await page.goto('/contest')
  await expect(page.getByText('No earnings-week contest is open.')).toBeVisible({ timeout: 40_000 })
})
