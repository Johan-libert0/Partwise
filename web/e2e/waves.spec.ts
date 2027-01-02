// The line background: behind every page, the sidebar, the top bar and pop-ups, for real and for test money.
import { expect, test, type Page } from '@playwright/test'
import { at } from './wallet.ts'

const PATHS = ['/', '/markets', '/portfolio', '/activity', '/create', '/news', '/report', '/leaderboard', '/contest', '/proof', '/help', '/no-such-page']
const ready = async (page: Page) => {
  await expect(page.locator('.main h1').first()).toBeVisible()
  await expect(page.locator('.main .skeleton')).toHaveCount(0)
  await page.waitForTimeout(600)
}
/** Shows only backgrounds, then tells how much the lines vary inside a box, and how bright they are on each side of a border. */
async function look(page: Page) {
  await page.addStyleTag({ content: '.side > *:not(.wave-part), .top > *:not(.wave-part), .page, .foot, .jobs { visibility: hidden !important; } .side { border-color: transparent !important; } html { scrollbar-width: none; }' })
  const png = (await page.screenshot()).toString('base64')
  // The same screen without the top bar's own strip, so with the page's lines in its place.
  const bare = await page.addStyleTag({ content: '.top { background: none !important; } .top > .wave-part { visibility: hidden !important; }' })
  const png2 = (await page.screenshot()).toString('base64')
  await bare.evaluate((e) => (e as HTMLElement).remove())
  return page.evaluate(async ([png, png2]) => {
    const load = async (data: string) => {
      const img = new Image()
      img.src = `data:image/png;base64,${data}`
      await img.decode()
      const c = document.createElement('canvas')
      ;[c.width, c.height] = [img.width, img.height]
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      return g
    }
    const [screen, without] = [await load(png), await load(png2)]
    const k = screen.canvas.width / innerWidth
    const grey = (x: number, y: number, w: number, h: number, g = screen) => {
      const d = g.getImageData(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))).data
      return Array.from({ length: d.length / 4 }, (_, i) => d[i * 4])
    }
    const spread = (a: number[]) => a.reduce((m, v) => Math.max(m, v), 0) - a.reduce((m, v) => Math.min(m, v), 255)
    const cut = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length
    const top = document.querySelector('.main .top')!.getBoundingClientRect(), side = document.querySelector('.side')!.getBoundingClientRect()
    const shown = side.right > 1 && getComputedStyle(document.querySelector('.side')!).visibility !== 'hidden'
    const wide = document.documentElement.clientWidth
    const strip = [top.left + 2, 2, wide - top.left - 4, top.height - 4] as const
    return {
      page: spread(grey(top.left + 20, top.bottom + 40, wide - top.left - 60, 300)), top: spread(grey(top.left + 20, 10, wide - top.left - 60, 40)),
      side: shown ? spread(grey(20, 200, side.width - 40, 300)) : null,
      // Lines that do not continue across the top bar's edge would differ from the page's own lines there.
      seam: cut(grey(...strip), grey(...strip, without)),
    }
  }, [png, png2])
}
for (const base of ['', '/test']) {
  test(`lines are behind every ${base ? 'test' : 'real'} money page and the sidebar, without a seam`, async ({ page }) => {
    test.setTimeout(150_000)
    for (const path of PATHS) {
      await page.goto(base + path || '/')
      await ready(page)
      const r = await look(page)
      expect(r.page, `${base}${path} page`).toBeGreaterThan(2)
      expect(r.top, `${base}${path} top`).toBeGreaterThan(2)
      if (r.side !== null) expect(r.side, `${base}${path} sidebar`).toBeGreaterThan(2)
      expect(r.seam, `${base}${path} seam`).toBeLessThan(0.5)
    }
  })
}
test('lines are in the light theme, the phone menu and pop-ups too', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'))
  await page.goto(at('/markets'))
  await ready(page)
  const r = await look(page)
  expect(r.page).toBeGreaterThan(2)
  if (r.side !== null) expect(r.side).toBeGreaterThan(2)
  await page.setViewportSize({ width: 390, height: 800 })
  await page.reload()
  await ready(page)
  const painted = (sel: string) => page.locator(sel).evaluate((c) => {
    const e = c as HTMLCanvasElement
    const g = Object.assign(document.createElement('canvas'), { width: e.width, height: e.height }).getContext('2d')!
    g.drawImage(e, 0, 0)
    const d = g.getImageData(0, 0, e.width, e.height).data
    return e.width > 50 && d.some((v, i) => i % 4 === 3 && v > 4)
  })
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect.poll(() => painted('.side > .wave-part')).toBe(true)
  // A menu longer than the screen: the lines still fill all of it at its end.
  await page.setViewportSize({ width: 390, height: 560 })
  const gap = () => page.locator('.side').evaluate((e) => {
    e.scrollTo(0, 1e5)
    const [s, c] = [e.getBoundingClientRect(), e.querySelector(':scope > .wave-part')!.getBoundingClientRect()]
    return { scrolled: e.scrollTop > 50, off: Math.max(Math.abs(s.top - c.top), Math.abs(s.bottom - c.bottom), Math.abs(s.left - c.left), Math.abs(s.right - c.right)) }
  })
  await expect.poll(async () => { const g = await gap(); return g.scrolled && g.off <= 1.5 }).toBe(true)
  const x = page.locator('.side-tools').getByRole('link', { name: 'Partwise on X' })
  await expect(x).toBeVisible()
  await expect(x).toHaveAttribute('href', 'https://x.com/PartwiseApp')
  await expect(x).toHaveAttribute('target', '_blank')
  await page.setViewportSize({ width: 390, height: 800 })
  await page.keyboard.press('Escape')
  await page.locator('.top').getByRole('button', { name: 'Connect wallet' }).click()
  await expect.poll(() => painted('dialog .wave-part')).toBe(true)
})
test('the lines move, and stand still for people who prefer less motion', async ({ page }) => {
  const frames = async () => {
    await page.goto(at('/help'))
    await ready(page)
    await page.waitForTimeout(600)
    const shot = () => page.locator('.top .wave-part').evaluate((c) => (c as HTMLCanvasElement).toDataURL())
    const a = await shot()
    await page.waitForTimeout(700)
    return a === (await shot())
  }
  expect(await frames()).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await frames()).toBe(false)
})
