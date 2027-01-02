// One site with both versions: the switch between real and test money. Build it with VITE_NETWORK=mainnet+local.
// Real money is only looked at here, on the real network. Nothing is sent.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ACCOUNTS, addWallet } from './wallet.ts'

const REAL = 4663
const TEST = 31337
const top = (page: Page) => page.locator('.main .top .money')
const menu = (page: Page) => page.locator('.side .money')
const wide = (page: Page) => page.setViewportSize({ width: 1440, height: 900 })
const button = (page: Page, word: 'Real' | 'Test', where = top) => where(page).getByRole('button', { name: `${word} money` })
const ready = async (page: Page) => {
  await expect(page.locator('.main h1').first()).toBeVisible()
  await expect(page.locator('.main .skeleton')).toHaveCount(0)
}
const mode = async (page: Page, word: 'Real' | 'Test') => {
  for (const where of [top, menu]) for (const w of ['Real', 'Test'] as const) await expect(where(page).locator('button').nth(w === 'Real' ? 0 : 1)).toHaveAttribute('aria-pressed', String(w === word))
}
const asks = (page: Page) => page.evaluate(() => (window as any).__asked as number[])
const wallet = async (page: Page, chainId: number, no = false) => {
  await addWallet(page, ACCOUNTS[3], { chainId })
  // Remembers the wallet's network from page to page, as a real wallet does, and counts how often it is asked to change it.
  await page.addInitScript(({ first, no }) => {
    const w = window as any
    w.__asked = []
    window.addEventListener('eip6963:announceProvider', (e) => {
      const p = (e as CustomEvent).detail.provider
      if (p.__seen) return
      p.__seen = true
      const real = p.request.bind(p)
      const now = () => Number(sessionStorage.getItem('chain') ?? first)
      p.request = async (r: { method: string; params?: any[] }) => {
        if (r.method === 'eth_chainId') return '0x' + now().toString(16)
        if (r.method === 'wallet_switchEthereumChain') {
          w.__asked.push(Number(r.params![0].chainId))
          if (no) throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
          sessionStorage.setItem('chain', String(Number(r.params![0].chainId)))
        }
        return real(r)
      }
    }, true)
  }, { first: chainId, no })
}

test('visitors land on real money, and both switches agree', async ({ page }) => {
  await wide(page)
  await page.goto('/')
  await ready(page)
  await mode(page, 'Real')
  await expect(page.locator('.side .net-text')).toHaveText('Robinhood Chain')
  await expect(page.locator('.side').getByRole('link', { name: 'Get test money' })).toHaveCount(0)
  await button(page, 'Real').click() // already there: nothing happens
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page).toHaveURL('/')
})
for (const where of ['top', 'menu'] as const) {
  test(`the ${where} switch goes to test money at once and asks before real money`, async ({ page }) => {
    const at = where === 'top' ? top : menu
    await wide(page)
    await page.goto('/markets')
    await ready(page)
    await button(page, 'Test', at).click()
    await expect(page).toHaveURL('/test/markets')
    await ready(page)
    await mode(page, 'Test')
    await expect(page.locator('.main')).toContainText('SpaceX by mission')
    await expect(page.locator('.foot')).toContainText('test money')

    const box = page.getByRole('dialog', { name: 'You are switching to real money' })
    await button(page, 'Real', at).click()
    await expect(box.locator('p')).toHaveText('Trades here use real ETH and tokens on Robinhood Chain.')
    await expect(box.getByRole('button')).toHaveText(['Continue', 'Cancel'])
    await box.getByRole('button', { name: 'Cancel' }).click()
    await expect(box).toBeHidden()
    await expect(page).toHaveURL('/test/markets')
    await button(page, 'Real', at).click()
    await page.keyboard.press('Escape')
    await expect(box).toBeHidden()
    await mode(page, 'Test')
    await button(page, 'Real', at).click()
    await box.getByRole('button', { name: 'Continue' }).click()
    await expect(page).toHaveURL('/markets')
    await ready(page)
    await mode(page, 'Real')
    await expect(page.locator('.main')).not.toContainText('SpaceX by mission')
  })
}
test('going to test money keeps the page where both versions have it', async ({ page }) => {
  await wide(page)
  for (const [from, to] of [['/', '/test'], ['/news', '/test/news'], ['/market/0', '/test/markets'], ['/worth/0', '/test/markets'], ['/admin', '/test/markets']]) {
    await page.goto(from)
    await ready(page)
    await button(page, 'Test').click()
    await expect(page).toHaveURL(to)
    await ready(page)
  }
})
test('going to real money keeps the page where both versions have it', async ({ page }) => {
  await wide(page)
  for (const [from, to] of [['/test', '/'], ['/test/help', '/help'], ['/test/test-money', '/markets'], ['/test/market/0', '/markets'], ['/test/worth/0', '/markets']]) {
    await page.goto(from)
    await ready(page)
    await button(page, 'Real').click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page).toHaveURL(to)
    await ready(page)
  }
})
test('links, reloads and the Back button stay in the right version', async ({ page }) => {
  await wide(page)
  await page.goto('/news')
  await ready(page)
  await button(page, 'Test').click()
  await expect(page).toHaveURL('/test/news')
  await ready(page)
  for (const a of await page.locator('.side a[href^="/"]').evaluateAll((all) => all.map((x) => x.getAttribute('href')))) expect(a).toMatch(/^\/test(\/|$)/)
  await page.locator('.side').getByRole('link', { name: 'Markets', exact: true }).click()
  await expect(page).toHaveURL('/test/markets')
  await page.reload()
  await ready(page)
  await mode(page, 'Test')
  await page.goBack()
  await expect(page).toHaveURL('/test/news')
  await page.goBack()
  await expect(page).toHaveURL('/news')
  await ready(page)
  await mode(page, 'Real')
  for (const a of await page.locator('.side a[href^="/"]').evaluateAll((all) => all.map((x) => x.getAttribute('href')))) expect(a).not.toMatch(/^\/test(\/|$)/)
  await page.goto('/test-money') // begins with the same letters, but is not test mode
  await ready(page)
  await mode(page, 'Real')
})
test('the wallet is asked once to change network, each way', async ({ page }) => {
  await wide(page)
  await wallet(page, REAL)
  await page.goto('/markets')
  await ready(page)
  await expect(page.locator('.top').getByText('0x90F7')).toBeVisible()
  expect(await asks(page)).toEqual([])
  await button(page, 'Test').click()
  await expect(page).toHaveURL('/test/markets')
  await expect.poll(() => asks(page)).toEqual([TEST])
  await ready(page)
  await expect(page.getByRole('button', { name: 'Switch network' })).toHaveCount(0)
  await button(page, 'Real').click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/markets')
  await expect.poll(() => asks(page)).toEqual([REAL])
  await page.reload()
  await ready(page)
  await page.waitForTimeout(600)
  expect(await asks(page)).toEqual([])
})
test('if the wallet refuses, the Switch network button is there and fits', async ({ page }) => {
  await wallet(page, REAL, true)
  await page.goto('/markets')
  await ready(page)
  await button(page, 'Test').click()
  await expect(page).toHaveURL('/test/markets')
  await expect.poll(() => asks(page)).toEqual([TEST])
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.getByRole('button', { name: 'Switch network' })).toBeInViewport({ ratio: 1 })
    await fits(page, width)
  }
  await page.reload()
  await ready(page)
  await page.waitForTimeout(600)
  expect(await asks(page)).toEqual([]) // never asked again by itself
})
/** Everything at the top is on screen, on one line, and nothing overlaps. */
async function fits(page: Page, width: number) {
  const r = await page.evaluate(() => {
    const shown = [...document.querySelectorAll('.main .top > :not(dialog, .wave-part)')].map((e) => ({ name: e.className, b: e.getBoundingClientRect() })).filter((x) => x.b.width > 0)
    return { wide: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth, items: shown.map((x) => ({ name: x.name, left: x.b.left, right: x.b.right, y: x.b.top + x.b.height / 2 })) }
  })
  expect(r.wide, `at ${width}`).toBeLessThanOrEqual(r.screen)
  const line = r.items.filter((x) => width > 720 || !x.name.includes('switch')).sort((a, b) => a.left - b.left)
  line.forEach((x, i) => {
    expect(x.left, `${x.name} at ${width}`).toBeGreaterThanOrEqual(i ? line[i - 1].right : 0)
    expect(x.right, `${x.name} at ${width}`).toBeLessThanOrEqual(r.screen)
    expect(Math.abs(x.y - line[0].y), `${x.name} at ${width}`).toBeLessThan(3)
  })
}
for (const connected of [false, true]) {
  test(`the top row fits every width ${connected ? 'with' : 'without'} a wallet`, async ({ page }) => {
    if (connected) await wallet(page, REAL)
    await page.goto('/')
    await ready(page)
    if (connected) await expect(page.locator('.top').getByText('0x90F7')).toBeVisible()
    for (const width of [320, 340, 360, 375, 381, 390, 412, 421, 480, 720, 768, 1024, 1101, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(top(page)).toBeVisible()
      await fits(page, width)
    }
  })
}
test('on a phone the words are short at the top and full in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/test/markets')
  await ready(page)
  const seen = (where: typeof top) => where(page).evaluate((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
  expect(await seen(top)).toBe('Real Test')
  await expect(menu(page)).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(menu(page)).toBeInViewport({ ratio: 1 })
  expect(await seen(menu)).toBe('Real money Test money')
  await button(page, 'Real', menu).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/markets')
})
test('a folded menu hides its switch and the top one stays', async ({ page }) => {
  await wide(page)
  await page.goto('/')
  await ready(page)
  await page.getByRole('button', { name: 'Shrink or expand the menu' }).click()
  await expect(menu(page)).toBeHidden()
  await expect(top(page)).toBeVisible()
  await page.setViewportSize({ width: 900, height: 800 })
  await expect(menu(page)).toBeHidden()
  await expect(top(page)).toBeVisible()
})
test('each version has its own risk checks, and no page has errors', async ({ page }) => {
  test.setTimeout(120_000) // 22 page loads; each still has its own 15 seconds
  const problems: string[] = []
  const files: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('request', (r) => r.url().includes('/data/') && files.push(new URL(r.url()).pathname))
  for (const path of ['/', '/markets', '/portfolio', '/activity', '/create', '/news', '/report', '/leaderboard', '/contest', '/proof', '/help']) {
    for (const base of ['', '/test']) {
      files.length = 0
      await page.goto(base + path)
      await ready(page)
      if (path === '/help') {
        await expect.poll(() => files).toContain(`/data${base}/risk.json`)
        expect(files).not.toContain(base ? '/data/risk.json' : '/data/test/risk.json')
      }
    }
  }
  expect(problems).toEqual([])
})
for (const theme of ['light', 'dark']) {
  test(`the switch and its question are accessible in ${theme} colours`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    const check = async () => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(' | ')}`)).toEqual([])
    }
    for (const path of ['/', '/test/markets']) {
      await page.goto(path)
      await ready(page)
      await page.waitForTimeout(500)
      await check()
    }
    await button(page, 'Real').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.waitForTimeout(400)
    await check()
  })
}
