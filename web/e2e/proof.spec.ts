// The Live proof page: its figures must be the network's own.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createPublicClient, erc20Abi, formatUnits, http } from 'viem'
import { hubAbi } from '../../shared/abi.ts'
import type { Deployment } from '../../shared/assets.ts'
import { CHAINS } from '../../shared/chains.ts'
import { at } from './wallet.ts'

const D = JSON.parse(readFileSync(new URL('../../shared/deployments/local.json', import.meta.url), 'utf8')) as Deployment
const pub = createPublicClient({ chain: CHAINS.local, transport: http() })
const show = (x: bigint, decimals: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(Number(formatUnits(x, decimals)))

test('shows what the contract holds and owes', async ({ page }) => {
  await page.goto(at('/proof'))
  await expect(page.getByRole('heading', { name: 'Everything is fully backed' })).toBeVisible()
  const tsla = D.assets.find((a) => a.key === 'TSLA')!
  const held = await pub.readContract({ address: tsla.token, abi: erc20Abi, functionName: 'balanceOf', args: [D.hub] })
  const owed = (await pub.readContract({ address: D.hub, abi: hubAbi, functionName: 'getAsset', args: [BigInt(tsla.id)] })).held
  const cells = page.locator('section', { hasText: 'Tokens in the contract' }).getByRole('row', { name: /^Tesla/ }).locator('td')
  await expect(cells.nth(1)).toHaveText(show(held, 18))
  await expect(cells.nth(2)).toHaveText(show(owed, 18))
  await expect(cells.nth(3)).toHaveText('100.0%')
  await expect(page.locator('section', { hasText: 'Parts and the tokens behind them' }).locator('tbody tr')).toHaveCount(5)
  await expect(page.locator('section', { hasText: 'Parts and the tokens behind them' }).locator('td.n .up')).toHaveCount(5)
})
test('says it plainly when tokens are missing', async ({ page }) => {
  // The network's answer to "how many tokens does the contract hold" is changed to 1 for every token.
  await page.route('http://127.0.0.1:8545/', async (route) => {
    const asked = route.request().postDataJSON()
    const answer = await (await route.fetch()).json()
    const change = (q: any, a: any) => (q.method === 'eth_call' && q.params[0].data?.startsWith('0x70a08231') ? { ...a, result: `0x${'1'.padStart(64, '0')}` } : a)
    await route.fulfill({ json: Array.isArray(asked) ? answer.map((a: any) => change(asked.find((q: any) => q.id === a.id), a)) : change(asked, answer) })
  })
  await page.goto(at('/proof'))
  await expect(page.getByRole('heading', { name: 'Something is not fully backed' })).toBeVisible()
  await expect(page.locator('section', { hasText: 'Tokens in the contract' }).locator('td .down')).toHaveCount(5)
})
