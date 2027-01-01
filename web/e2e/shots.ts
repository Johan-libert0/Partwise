// Takes a picture of every page. Usage: node e2e/shots.ts <folder> [width] [light|dark] [path...]
import { chromium } from '@playwright/test'
import { ACCOUNTS, addWallet } from './wallet.ts'
const [dir, width = '1440', theme = 'light', ...only] = process.argv.slice(2)
const paths = only.length ? only : ['/', '/markets', '/market/0', '/portfolio', '/activity', '/news', '/report', '/leaderboard', '/contest', '/proof', '/create', '/test-money', '/help', '/admin']
const b = await chromium.launch({ channel: 'msedge' })
await Promise.all([0, 1, 2].map(async (lane) => {
  const c = await b.newContext({ viewport: { width: Number(width), height: Number(width) < 700 ? 844 : 900 }, reducedMotion: 'reduce', baseURL: process.env.BASE ?? 'http://127.0.0.1:4173' })
  for (const p of paths.filter((_, i) => i % 3 === lane)) {
    const page = await c.newPage()
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    await addWallet(page, ACCOUNTS[p === '/admin' ? 0 : 3])
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(p, m.type(), m.text().slice(0, 300)))
    page.on('pageerror', (e) => console.log(p, 'PAGE ERROR', e.message.slice(0, 300)))
    await page.goto(p)
    await page.waitForFunction(() => document.querySelector('h1') && !document.querySelector('.skeleton'), null, { timeout: 15_000 }).catch(() => console.log(p, 'still loading'))
    await page.waitForTimeout(900)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (over > 0) console.log(p, 'wider than the screen by', over)
    await page.screenshot({ path: `${dir}/${width}-${theme}-${p === '/' ? 'home' : p.slice(1).replace(/\//g, '-')}.png`, fullPage: true })
    await page.close()
  }
}))
await b.close()
