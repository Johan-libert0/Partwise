// Moving through the whole site by scrolling alone: the liquid page change.
import { expect, test, type Page } from '@playwright/test'
import { ACCOUNTS, addWallet, at } from './wallet.ts'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })
const PATHS = ['/', '/markets', '/portfolio', '/activity', '/create', '/news', '/report', '/leaderboard', '/contest', '/proof', '/test-money', '/help']
const NAMES = ['', 'Markets', 'Portfolio', 'Activity', 'Create market', 'News', 'Weekly report', 'Leaderboard', 'Contest', 'Live proof', 'Get test money', 'Help']
const liquid = (page: Page) => page.locator('canvas.liquid')

async function open(page: Page, path: string) {
  await page.goto(at(path))
  await expect(page.locator('h1').first()).toBeVisible()
  await expect(page.locator('.skeleton')).toHaveCount(0)
  await page.evaluate((base) => {
    const w = window as unknown as { went: string[] }
    w.went = []
    const real = history.pushState.bind(history)
    history.pushState = (s, t, u) => { real(s, t, u); w.went.push(location.pathname.slice(base.length) || '/') }
  }, at('/').replace(/^\/$/, ''))
}
const went = (page: Page) => page.evaluate(() => (window as unknown as { went: string[] }).went)
const toEnd = async (page: Page, bottom = true) => {
  let same = 0
  for (let i = 0, tall = 0; i < 40 && same < 4; i++) { // the page can still grow while its data arrives
    const now = await page.evaluate((b) => { scrollTo({ top: b ? 1e7 : 0, behavior: 'instant' }); return document.documentElement.scrollHeight }, bottom)
    same = now === tall ? same + 1 : 0
    tall = now
    await page.waitForTimeout(150)
  }
}
const place = (page: Page) => page.evaluate(() => ({ y: Math.round(scrollY), end: document.documentElement.scrollHeight - innerHeight }))
/** One sweep up or down over a share of the screen: a real finger where the browser allows it, otherwise the wheel. Safari on phones takes neither, so it gets the events a finger causes. */
async function sweep(page: Page, share: number, { drop = true, steps = 8 } = {}) {
  const { width, height } = page.viewportSize()!
  const [phone, name] = [test.info().project.use.isMobile, page.context().browser()!.browserType().name()]
  const x = Math.round(width / 2), from = Math.round(height * (share > 0 ? 0.85 : 0.15)), n = steps
  let up = async () => {}
  if (phone && name === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] })
    for (let i = 1; i <= n; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from - (share * height * i) / n }] })
      await page.waitForTimeout(25)
    }
    up = async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  } else if (phone) {
    const send = (type: string, y: number, over = false) => page.evaluate(({ type, x, y, over }) => {
      const e = new Event(type, { bubbles: true, cancelable: true })
      const at = document.elementFromPoint(x, Math.min(innerHeight - 1, Math.max(0, y))) ?? document.body
      Object.assign(e, { touches: over ? [] : [{ identifier: 1, clientX: x, clientY: y, target: at }] })
      at.dispatchEvent(e)
    }, { type, x, y, over })
    await send('touchstart', from)
    for (let i = 1; i <= n; i++) { await send('touchmove', from - (share * height * i) / n); await page.waitForTimeout(25) }
    up = () => send('touchend', 0, true)
  } else {
    await page.mouse.move(x, height / 2)
    for (let i = 0; i < n; i++) { await page.mouse.wheel(0, (share * height) / n); await page.waitForTimeout(25) }
  }
  if (drop) { await page.waitForTimeout(160); await up() } // slow enough not to count as a flick
  return up
}
const isAt = async (page: Page, i: number) => {
  await expect(page).toHaveURL(at(PATHS[i]))
  await expect(liquid(page)).toBeHidden({ timeout: 8_000 })
  if (!i) return
  await expect(page).toHaveTitle(new RegExp(`^${NAMES[i]} ·`))
  if (!test.info().project.use.isMobile) await expect(page.locator('.full-nav [aria-current=page]')).toHaveText(NAMES[i])
}

test('scrolling walks through every page in order, and back again', async ({ page }) => {
  test.setTimeout(150_000)
  await open(page, '/')
  for (let i = 1; i < PATHS.length; i++) {
    await toEnd(page)
    await sweep(page, 0.5)
    await isAt(page, i)
    expect((await place(page)).y, 'the next page opens at its start').toBeLessThanOrEqual(1)
  }
  for (let i = PATHS.length - 2; i >= 6; i--) {
    await toEnd(page, false)
    await sweep(page, -0.5)
    await isAt(page, i)
    const { y, end } = await place(page)
    expect(end - y, 'the previous page opens at its end').toBeLessThanOrEqual(2)
  }
  expect(await went(page)).toEqual([...PATHS.slice(1), '/test-money', '/proof', '/contest', '/leaderboard', '/report'])
  await page.goBack()
  await isAt(page, 7)
  await page.goForward()
  await isAt(page, 6)
})
test('the liquid follows the movement: small ones spring back, and scrolling inside a page stays normal', async ({ page }) => {
  await open(page, '/markets')
  await page.waitForTimeout(2_500)
  await sweep(page, 0.3) // from the middle of a page this only scrolls, or on a page that fits does nothing yet
  await toEnd(page)
  await page.waitForTimeout(2_000)
  const url = page.url()
  const up = await sweep(page, 0.1, { drop: false })
  await expect(liquid(page)).toBeVisible()
  await page.waitForTimeout(160)
  await up()
  await expect(liquid(page)).toBeHidden()
  expect(page.url()).toBe(url)
  expect(await went(page)).toEqual([])
})
test('one long sweep is one page', async ({ page }) => {
  await open(page, '/create')
  await toEnd(page)
  await page.waitForTimeout(2_000)
  await sweep(page, 0.8)
  await isAt(page, 5)
  await page.waitForTimeout(1_500)
  expect(await went(page)).toEqual(['/news'])
})
test('a sweep that starts before the next page is ready still counts in full', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse wheel')
  for (let i = 0; i < 3; i++) {
    await open(page, '/')
    // Small wheel steps from the first moment, ending as soon as the liquid shows. Together they are more than enough.
    const turned = await page.evaluate(async () => {
      let sum = 0
      scrollTo({ top: 1e7, behavior: 'instant' }) // these events do not scroll by themselves
      const moving = () => document.querySelector<HTMLElement>('canvas.liquid')!.style.visibility === 'visible'
      for (let n = 0; n < 400 && !moving(); n++) {
        document.querySelector('.main')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, bubbles: true, cancelable: true }))
        sum += 30
        if (!moving()) await new Promise((ok) => setTimeout(ok, 15))
      }
      return sum / innerHeight
    })
    expect(turned).toBeGreaterThan(0.15)
    await isAt(page, 1)
  }
})
test('nothing before the front page or after the last one', async ({ page }) => {
  await open(page, '/')
  await sweep(page, -0.5)
  await page.waitForTimeout(800)
  await isAt(page, 0)
  await open(page, '/help')
  await toEnd(page)
  await sweep(page, 0.5)
  await page.waitForTimeout(800)
  await isAt(page, PATHS.length - 1)
})
test('the page under the liquid is the page that appears', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit' && !!test.info().project.use.isMobile, 'measured in the other setups')
  // The background's lines move all the time and bend around the pointer, so they are held still: everything that draws them gets the same moment.
  await page.addInitScript(() => {
    const names = new WeakMap<WebGLUniformLocation, string>()
    const gl = WebGL2RenderingContext.prototype
    const [find, one, four] = [gl.getUniformLocation, gl.uniform1f, gl.uniform4f]
    gl.getUniformLocation = function (p, name) {
      const at = find.call(this, p, name)
      if (at) names.set(at, name)
      return at
    }
    gl.uniform1f = function (at, v) { one.call(this, at, at && /^(uTime|uCycle)$/.test(names.get(at) ?? '') ? 20 : v) }
    gl.uniform4f = function (at, ...v) { four.call(this, at, ...(at && names.get(at) === 'uMouse' ? [0, 0, 0, 0.2] as const : v)) }
  })
  await open(page, '/portfolio')
  await toEnd(page)
  await page.waitForTimeout(2_500)
  // Keep the last picture the liquid shows, then compare it with the real page.
  await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas.liquid')!
    const w = window as unknown as { last?: HTMLCanvasElement }
    const real = WebGL2RenderingContext.prototype.drawArrays
    WebGL2RenderingContext.prototype.drawArrays = function (...a) {
      real.apply(this, a)
      if (this.canvas !== c || this.getParameter(this.FRAMEBUFFER_BINDING)) return // not yet on screen: the lines for behind the pages
      const k = document.createElement('canvas')
      ;[k.width, k.height] = [c.width, c.height]
      k.getContext('2d')!.drawImage(c, 0, 0)
      w.last = k
    }
  })
  await sweep(page, 0.5)
  await isAt(page, 3)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(700)
  const png = (await page.screenshot()).toString('base64')
  const off = await page.evaluate(async (png) => {
    const last = (window as unknown as { last: HTMLCanvasElement }).last
    const img = new Image()
    img.src = `data:image/png;base64,${png}`
    await img.decode()
    // Compared at full size and then averaged in blocks: shrinking the fine lines in one go differs between a canvas and an image.
    const wide = document.documentElement.getBoundingClientRect().width
    const [w, h, size] = [Math.round(wide), innerHeight, 8]
    const blocks = (from: CanvasImageSource, iw: number, ih: number) => {
      const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!
      g.imageSmoothingQuality = 'high'
      g.drawImage(from, 0, 0, iw, ih, 0, 0, w, h)
      const d = g.getImageData(0, 0, w, h).data
      const [cols, rows] = [Math.floor(w / size), Math.floor(h / size)]
      const sum = new Float32Array(cols * rows)
      for (let y = 0; y < rows * size; y++) for (let x = 0; x < cols * size; x++) sum[Math.floor(y / size) * cols + Math.floor(x / size)] += d[(y * w + x) * 4] / size ** 2
      return sum
    }
    const [a, b] = [blocks(last, last.width, last.height), blocks(img, (img.naturalWidth * wide) / innerWidth, img.naturalHeight)]
    let different = 0
    for (const [i, v] of a.entries()) if (Math.abs(v - b[i]) > 20) different++
    return different / a.length
  }, png)
  expect(off).toBeLessThan(0.02)
})
test('scrolling is the only control: no button, arrow or panel', async ({ page }) => {
  await open(page, '/markets')
  await toEnd(page)
  await page.waitForTimeout(2_000)
  await expect(page.locator('.drag, .drag-btn, .liquid-drag, .liquid-drag__arrow')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /drag|next page|previous page/i })).toHaveCount(0)
  await expect(page.locator('.top button:visible')).toHaveText([...(test.info().project.use.isMobile ? [''] : []), ...(at('/') === '/' ? [] : [/^Real/, /^Test/]), 'Connect wallet'])
  // The preview used for the picture is out of reach for the keyboard, screen readers and the pointer.
  for (const p of await page.locator('.preview').all()) await expect(p).toHaveAttribute('inert', '')
})
test('the keys that scroll a page go on to the next one', async ({ page }) => {
  await open(page, '/news')
  await toEnd(page)
  await page.keyboard.press('PageDown')
  await isAt(page, 6)
  await page.keyboard.press('ArrowUp')
  await isAt(page, 5)
  expect(await went(page)).toEqual(['/report', '/news'])
})
test('typing, open windows and the menu are left alone', async ({ page, isMobile }) => {
  await open(page, '/create')
  await toEnd(page)
  await page.locator('#c-about').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('PageDown')
  await page.waitForTimeout(700)
  await expect(page).toHaveURL(at('/create'))
  await page.locator('.top').getByRole('button', { name: 'Connect wallet' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await sweep(page, 0.5)
  await page.waitForTimeout(700)
  await expect(page).toHaveURL(at('/create'))
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click()
  await page.locator('.full-nav').getByRole('link', { name: 'Contest' }).click()
  await isAt(page, PATHS.indexOf('/contest'))
})
test('a market leads on to the page after Markets, and back to Markets', async ({ page }) => {
  await open(page, '/market/0')
  await toEnd(page)
  await sweep(page, 0.5)
  await isAt(page, 2)
  await open(page, '/market/0')
  await toEnd(page, false)
  await sweep(page, -0.5)
  await isAt(page, 1)
})
test('the owner’s own page comes last, for the owner only', async ({ page }) => {
  await addWallet(page, ACCOUNTS[0])
  await open(page, '/help')
  await toEnd(page)
  await sweep(page, 0.5)
  await expect(page).toHaveURL(at('/admin'))
})
for (const kind of ['less motion asked for', 'no WebGL']) {
  test(`with ${kind}, scrolling still changes the page, without the liquid`, async ({ page, isMobile }) => {
    // One turn of the wheel: a slow computer can stretch several over seconds, and the last ones then rightly scroll the new page.
    const steps = isMobile ? 8 : 1
    if (kind === 'no WebGL') await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) { return type === 'webgl2' ? null : (real as Function).call(this, type, ...rest) } as typeof real
    })
    else await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/activity')
    await toEnd(page)
    await sweep(page, 0.5, { steps })
    await isAt(page, 4)
    expect((await place(page)).y).toBeLessThanOrEqual(1)
    await page.waitForTimeout(1_000) // a second gesture, not the rest of the first
    await sweep(page, -0.5, { steps })
    await isAt(page, 3)
    expect(await went(page)).toEqual(['/create', '/activity'])
  })
}
test('slow single notches of a mouse wheel add up', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no wheel')
  await open(page, '/news')
  await toEnd(page)
  await page.waitForTimeout(2_000)
  await page.mouse.move(700, 450)
  for (let i = 0; i < 6 && page.url().endsWith('/news'); i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(330) }
  await isAt(page, 6)
  await page.waitForTimeout(800)
  expect(await went(page)).toEqual(['/report'])
})
