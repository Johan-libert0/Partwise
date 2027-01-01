import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fakeFeed } from './feed.ts'
import { ACCOUNTS, addWallet, at } from './wallet.ts'

const PAGES = ['/', '/markets', '/market/0', '/worth/0?part=1', '/portfolio', '/activity', '/news', '/report', '/leaderboard', '/contest', '/proof', '/create', '/test-money', '/help', '/admin', '/no-such-page', '/market/999']
const ready = async (page: Page) => {
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await page.waitForTimeout(500) // balances arrive and buttons become active
}
const watch = (page: Page) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  return problems
}

for (const path of PAGES) {
  test(`${path} fits every screen and has no errors`, async ({ page }) => {
    const problems = watch(page)
    await addWallet(page, ACCOUNTS[path === '/admin' ? 0 : 3])
    await page.goto(at(path))
    await ready(page)
    for (const width of [320, 390, 768, 1024, 1440, 2200]) {
      await page.setViewportSize({ width, height: 900 })
      const look = () => page.evaluate(() => {
        const w = document.documentElement.clientWidth
        const scrolls = (e: Element | null): boolean => !!e && (['auto', 'scroll'].includes(getComputedStyle(e).overflowX) || scrolls(e.parentElement))
        return [...document.querySelectorAll('.main *')].filter((e) => e.getBoundingClientRect().right > w + 1 && !scrolls(e.parentElement) && !e.closest('.sr, .clip')).slice(0, 3).map((e) => e.outerHTML.slice(0, 120))
      })
      await expect.poll(look, { message: `at ${width} wide`, timeout: 4_000 }).toEqual([]) // charts redraw a moment after a resize
    }
    expect(problems).toEqual([])
  })
  for (const theme of ['light', 'dark']) {
    test(`${path} is accessible in ${theme} colours`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
      await addWallet(page, ACCOUNTS[path === '/admin' ? 0 : 3])
      await page.goto(at(path))
      await ready(page)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(' | ')}`)).toEqual([])
    })
  }
}
test('works without a wallet', async ({ page, isMobile }) => {
  await page.goto(at('/portfolio'))
  await page.locator('main').getByRole('button', { name: 'Connect wallet' }).click()
  await expect(page.getByRole('dialog')).toContainText(isMobile ? 'Open this site inside your wallet’s own browser' : 'No wallet was found')
  if (isMobile) await expect(page.getByRole('dialog').getByRole('link', { name: 'Open in MetaMask' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.goto(at('/market/0'))
  await page.locator('#t-amount').fill('0.05')
  await expect(page.locator('.lines dd.strong').first()).toContainText('CARS')
  await expect(page.locator('aside').getByRole('button', { name: 'Connect wallet' })).toBeEnabled()
})
test('phone menu opens, closes and moves between pages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(at('/'))
  await ready(page)
  await expect(page.getByRole('link', { name: 'Portfolio' })).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('link', { name: 'Portfolio' }).click()
  await expect(page).toHaveURL(at('/portfolio'))
  await expect(page.getByRole('link', { name: 'Portfolio' })).toBeHidden()
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Portfolio' })).toBeHidden()
})
test('menu sections fold, open by themselves for the current page, and hold real links', async ({ page, isMobile }) => {
  await page.goto(at('/help'))
  await ready(page)
  const menu = async () => { if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click() }
  await menu()
  const explore = page.getByRole('button', { name: 'Explore' })
  const news = page.getByRole('link', { name: 'News', exact: true })
  await expect(page.getByRole('link', { name: 'Help', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(news).toHaveAttribute('href', at('/news'))
  await news.click()
  await expect(page).toHaveURL(at('/news'))
  await page.goBack()
  await expect(page).toHaveURL(at('/help'))
  await expect(page.locator('h1')).toHaveText('Help') // a page change closes the menu, so let it finish first
  await menu()
  await expect(page.getByRole('link', { name: 'Help', exact: true })).toHaveAttribute('aria-current', 'page') // follows the Back button
  await explore.click()
  await expect(explore).toHaveAttribute('aria-expanded', 'false')
  await expect(news).toHaveCount(0) // hidden from screen readers and the keyboard while folded
  await page.goForward()
  await expect(page).toHaveURL(at('/news'))
  await expect(page.locator('h1')).toHaveText('News')
  await menu()
  await expect(explore).toHaveAttribute('aria-expanded', 'true')
  await expect(news).toHaveAttribute('aria-current', 'page')
})
test('on the wrong network the top bar still fits a phone, with the menu in reach', async ({ page }) => {
  await addWallet(page, ACCOUNTS[3], { chainId: 1 })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto(at('/help'))
    await ready(page)
    await expect(page.getByRole('button', { name: 'Switch network' })).toBeInViewport({ ratio: 1 })
    const b = (await page.getByRole('button', { name: 'Open menu' }).boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.width).toBe(44)
  }
})
test('sidebar folds and colours change, and both are remembered', async ({ page, isMobile }) => {
  await page.goto(at('/'))
  await ready(page)
  if (isMobile) { // phones have a sliding menu instead of a folding one
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('button', { name: 'Use light colours' }).click()
    await page.reload()
    await expect(page.locator('html')).not.toHaveAttribute('data-theme')
    return
  }
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
  await page.getByRole('button', { name: 'Shrink or expand the menu' }).click()
  await page.getByRole('button', { name: 'Use light colours' }).click()
  await page.reload()
  await expect(page.locator('.shell')).toHaveAttribute('data-small', 'true')
  await expect(page.locator('html')).not.toHaveAttribute('data-theme')
})
test('the front page stands apart from the menu, and the logo always leads back to it', async ({ page, isMobile }) => {
  await page.goto(at('/'))
  await ready(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Split a stock. Trade its parts.')
  await expect(page.locator('.side a[aria-current]')).toHaveCount(0)
  for (const path of ['/markets', '/market/0', '/news', '/help', '/no-such-page']) {
    await page.goto(at(path))
    await ready(page)
    await page.getByRole('link', { name: 'Partwise home' }).click()
    await expect(page).toHaveURL(at('/'))
  }
  await page.locator('main').getByRole('link', { name: 'View markets' }).click()
  await expect(page).toHaveURL(at('/markets'))
  if (!isMobile) await expect(page.locator('.full-nav').getByRole('link', { name: 'Markets' })).toHaveAttribute('aria-current', 'page')
})
test('the hero holds the heading, the introduction and two buttons, in the middle of the page', async ({ page }) => {
  await page.goto(at('/'))
  await ready(page)
  const hero = page.locator('.hero')
  expect(await hero.locator('> *').evaluateAll((all) => all.map((e) => e.tagName))).toEqual(['H1', 'P', 'DIV'])
  for (const [width, height] of [[1920, 1080], [1440, 900], [1024, 768], [820, 1180], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
    const [h1, p, main] = [(await hero.locator('h1').boundingBox())!, (await hero.locator('p').boundingBox())!, (await page.locator('.main').boundingBox())!]
    const middle = main.x + main.width / 2
    expect(Math.abs(h1.x + h1.width / 2 - middle), `heading at ${width}`).toBeLessThan(2)
    expect(Math.abs(p.x + p.width / 2 - middle), `introduction at ${width}`).toBeLessThan(2)
    for (const part of ['h1', 'p']) expect(await hero.locator(part).evaluate((e) => getComputedStyle(e).textAlign)).toBe('center')
    const buttons = await hero.locator('.row a').evaluateAll((all) => all.map((e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, bottom: b.bottom } }))
    expect(buttons).toHaveLength(2)
    expect(Math.abs((Math.min(...buttons.map((b) => b.left)) + Math.max(...buttons.map((b) => b.right))) / 2 - middle), `buttons at ${width}`).toBeLessThan(2)
    expect(Math.abs((h1.y + Math.max(...buttons.map((b) => b.bottom))) / 2 - height / 2), `height at ${width}`).toBeLessThan(3) // as much space above as below
  }
  // Nothing else on the page: everything has its own page.
  await expect(page.locator('main > *')).toHaveCount(1)
  const main = page.locator('main')
  await expect(main.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', at('/help'))
  await main.getByRole('link', { name: 'View markets' }).click()
  await page.locator('.market').first().click()
  await expect(page).toHaveURL(/\/market\/\d+$/)
})
test('dark grey page, sections see-through and never a closed box', async ({ page }) => {
  for (const path of ['/markets', '/market/0', '/create', '/help', '/worth/0', '/proof', '/contest', '/news', '/report', '/portfolio']) {
    await page.goto(at(path))
    await ready(page)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(38, 38, 38)')
    const cards = await page.locator('.main .card').evaluateAll((all) => all.map((e) => { const c = getComputedStyle(e); return { fill: c.backgroundColor, lines: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth].join(' '), frame: e.classList.contains('frame') } }))
    if (path !== '/worth/0' && path !== '/report') expect(cards.length).toBeGreaterThan(0)
    expect(cards.filter((c) => c.frame).length, path).toBe(path === '/market/0' ? 1 : 0)
    for (const h of await page.locator('.main :is(h1, h2, h3, th, summary, .facts dt, .activity-ribbon__label), .side :is(.logo .label, .branched-menu__head)').evaluateAll((all) => all.map((e) => { const c = getComputedStyle(e); return `${c.fontWeight} ${c.fontStretch} ${e.matches('.hero > h1') ? 'front ' : ''}${c.fontFamily}` }))) expect(h).toMatch(/^700 (75% |100% front )"?Instrument Sans/)
    for (const c of cards) expect(c, path).toEqual({ fill: 'rgba(0, 0, 0, 0)', lines: c.frame ? '0px 0px 0px 0px' : '1px 0px 0px 0px', frame: c.frame })
  }
})
test('history loads under the network’s limits on long searches', async ({ page }) => {
  // The rule of Robinhood Chain's public server, with a much shorter limit.
  await page.route('http://127.0.0.1:8545/**', async (route) => {
    const body = route.request().postDataJSON()
    const long = (q: { method: string; params: { address: unknown; topics?: unknown[]; fromBlock: string; toBlock: string }[] }) => {
      if (q.method !== 'eth_getLogs') return false
      const f = q.params[0]
      const several = Array.isArray(f.address) || f.topics?.some(Array.isArray)
      return Number(f.toBlock) - Number(f.fromBlock) >= (several ? 10 : 100_000)
    }
    const all = Array.isArray(body) ? body : [body]
    if (!all.some(long)) return route.continue()
    const no = all.map((q) => ({ jsonrpc: '2.0', id: q.id, error: { code: -32602, message: 'query spans too many blocks, but only 10 are allowed for this request; narrow the block range, or send one value per position' } }))
    await route.fulfill({ json: Array.isArray(body) ? no : no[0], headers: { 'access-control-allow-origin': '*' } })
  })
  await page.goto(at('/markets'))
  await ready(page)
  await expect(page.locator('.market').first()).toBeVisible()
  await expect(page.locator('.note.stop')).toHaveCount(0)
})
test('the light on a button follows the cursor and settles again', async ({ page, isMobile }) => {
  test.skip(isMobile, 'touch screens have no cursor')
  await page.goto(at('/'))
  await ready(page)
  const button = page.locator('main').getByRole('link', { name: 'How it works' })
  await button.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(button).toHaveAttribute('data-lit', '')
  const box = (await button.boundingBox())!
  // Brightness of the left and right ends of the edge, read from the light's own canvas.
  const ends = () => button.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    const g = c.getContext('2d')!
    const sum = (x: number) => g.getImageData(x, 0, Math.floor(c.width / 4), c.height).data.reduce((a, v) => a + v, 0)
    return [sum(0), sum(Math.floor(c.width * 0.75))]
  })
  const rest = await ends()
  await page.mouse.move(box.x + box.width + 6, box.y + box.height / 2)
  await expect.poll(async () => (await ends())[1]).toBeGreaterThan(rest[1] * 1.3)
  await page.mouse.move(box.x - 6, box.y + box.height / 2)
  await expect.poll(async () => (await ends())[0]).toBeGreaterThan(rest[0] * 1.3)
  await page.mouse.move(box.x + 700, box.y + 400)
  await expect.poll(async () => Math.abs((await ends())[0] / rest[0] - 1)).toBeLessThan(0.03)
})
test('search, filter and sort work', async ({ page }) => {
  await page.goto(at('/markets'))
  await ready(page)
  await page.getByPlaceholder('Search markets and parts').fill('starship')
  await expect(page.locator('.market')).toHaveCount(1)
  await page.getByPlaceholder('Search markets and parts').fill('')
  await page.getByRole('button', { name: 'Crypto' }).click()
  await expect(page.locator('.market')).toHaveCount(2)
})
test('a new price moves the chart smoothly, and readings match the published prices', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const now = Math.floor(Date.now() / 1000)
  const rounds: [number, number][] = Array.from({ length: 400 }, (_, i) => [now - (400 - i) * 1800, 300 + (i % 40)])
  await fakeFeed(page, rounds)
  await page.goto(at('/market/0'))
  const card = page.locator('section[aria-label="Charts"]')
  await card.getByRole('button', { name: 'Tesla price' }).click()
  const chart = card.getByRole('slider', { name: 'Tesla price' })
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now, \$339\.00/)
  const line = chart.locator('path').first()
  // Record every shape the line takes from here on.
  await line.evaluate((el) => {
    const w = window as unknown as { shapes: Set<string> }
    w.shapes = new Set([el.getAttribute('d')!])
    new MutationObserver(() => w.shapes.add(el.getAttribute('d')!)).observe(el, { attributes: true, attributeFilter: ['d'] })
  })
  rounds.push([Math.floor(Date.now() / 1000), 361.5])
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now, \$361\.50/, { timeout: 25_000 })
  await page.waitForTimeout(900)
  expect(await page.evaluate(() => (window as unknown as { shapes: Set<string> }).shapes.size)).toBeGreaterThan(4)
  await expect(card.locator('.activity-ribbon__digits')).toHaveText('$361.50')
  // An earlier moment shows the price that applied then, and the reading returns to the newest one afterwards.
  await chart.scrollIntoViewIfNeeded()
  const box = (await chart.boundingBox())!
  const [x, y] = [box.x + box.width * 0.4, box.y + box.height / 2]
  if (isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.move(x, y)
  await expect(chart).not.toHaveAttribute('aria-valuetext', /^Now/)
  const [, price] = (await chart.getAttribute('aria-valuetext'))!.match(/\$([\d.]+)/)!
  const i = Number(await chart.getAttribute('aria-valuenow'))
  const total = Number(await chart.getAttribute('aria-valuemax'))
  const time = now - 7 * 86_400 + (i / total) * 7 * 86_400
  expect(rounds.filter(([t]) => Math.abs(t - time) < 3 * 3600).map(([, v]) => v.toFixed(2))).toContain(price)
  if (isMobile) await chart.press('End')
  else await page.mouse.move(box.x, box.y - 300)
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now, \$361\.50/)
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(chart).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('End')
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now/)
})
test('without the live feed, the price chart falls back to daily prices', async ({ page }) => {
  await page.route('https://rpc.mainnet.chain.robinhood.com/**', (r) => r.abort())
  await page.goto(at('/market/0'))
  const card = page.locator('section[aria-label="Charts"]')
  await card.getByRole('button', { name: 'Tesla price' }).click()
  await expect(card.getByText('Daily closing prices')).toBeVisible({ timeout: 40_000 })
  await expect(card.getByRole('button', { name: '24 h' })).toHaveCount(0)
  await expect(card.getByRole('slider')).toHaveAttribute('aria-valuetext', /\$\d/)
})
test('profit chart ends at the profit shown above it, and the trading chart follows the filter', async ({ page }) => {
  await addWallet(page, ACCOUNTS[3])
  await page.goto(at('/portfolio'))
  await ready(page)
  const profit = await page.locator('.facts div', { hasText: 'Profit and loss' }).locator('dd').innerText()
  await expect(page.getByRole('slider', { name: 'Profit and loss' })).toHaveAttribute('aria-valuetext', new RegExp(`^Now, ${profit.replace(/[+$.]/g, '\\$&')}`))
  await page.goto(at('/activity'))
  await expect(page.getByRole('slider', { name: 'Traded by everyone' })).toBeVisible()
  await page.getByRole('button', { name: 'Only me' }).click()
  await expect(page.getByRole('slider', { name: 'Traded by you' })).toBeVisible()
})
test('trading still works when the data files are missing', async ({ page }) => {
  await page.route('**/data/**/*.json', (r) => r.fulfill({ status: 404 }))
  await addWallet(page, ACCOUNTS[3])
  await page.goto(at('/news'))
  await expect(page.getByText('News is not available right now')).toBeVisible()
  await page.goto(at('/market/0'))
  await page.locator('#t-amount').fill('0.05')
  await expect(page.locator('aside').getByRole('button', { name: 'Buy CARS' })).toBeEnabled()
})
test('says so when the network does not answer', async ({ page }) => {
  await page.route('http://127.0.0.1:8545/**', (r) => r.abort())
  await page.goto(at('/markets'))
  await expect(page.locator('.note.stop, .note.warn').first()).toBeVisible({ timeout: 40_000 })
})
test('opens quickly', async ({ page }) => {
  await page.goto(at('/'))
  await expect(page.locator('.hero h1')).toBeVisible()
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length)
  // Sizes come from the browser's own record: copying each file out while the page opens slows the page down.
  const t = await page.evaluate(() => ({
    paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    size: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => /assets\/.*\.(js|css|woff2)/.test(r.name)).reduce((a, r) => a + r.decodedBodySize, 0),
  }))
  console.log(`first paint ${Math.round(t.paint)} ms, ${Math.round(t.size / 1024)} KB before compression`)
  expect(t.paint).toBeLessThan(1_500)
})
