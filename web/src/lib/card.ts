// The picture people can share: 1200 by 630 pixels, drawn on their own device. Nothing is uploaded.
import { linesPicture } from '../components/Waves.tsx'

export type Card = { company: string; question: string; answer: string; of: string; detail: string; move: { up: boolean | null; text: string }; line: number[]; parts: { name: string; share: number; on: boolean }[]; source: string; brand: string; site: string }
const HEAD = "'Instrument Sans Variable', 'Arial Narrow', sans-serif"
const MONO = "'IBM Plex Mono', ui-monospace, monospace"
const [GROUND, INK, SOFT, EDGE, UP, DOWN] = ['#262626', '#ededed', '#b4b4b4', '#3e3e3e', '#53c556', '#ff9a92']
const FILLS = ['#f5f5f5', '#c2c2c2', '#9a9a9a', '#737373', '#585858']

/** An empty picture with the site's background, and its way of writing. */
async function blank() {
  await Promise.all([document.fonts.load("700 condensed 40px 'Instrument Sans Variable'"), document.fonts.load("400 20px 'IBM Plex Mono'"), document.fonts.load("500 20px 'IBM Plex Mono'")]).catch(() => {})
  const [w, h, x, right] = [1200, 630, 64, 1136]
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = out.getContext('2d')!
  g.fillStyle = GROUND
  g.fillRect(0, 0, w, h)
  const lines = linesPicture(w, h)
  if (lines) g.drawImage(lines, 0, 0)
  // The same room between letters and words as in the site's headings
  const space = (font: string) => {
    const size = font.includes('condensed') ? Number(/(\d+)px/.exec(font)?.[1]) : 0
    g.letterSpacing = `${size * 0.015}px`
    g.wordSpacing = `${size * 0.12}px`
  }
  const write = (text: string, left: number, y: number, font: string, color: string, room = right - left) => {
    g.font = font
    space(font)
    g.fillStyle = color
    let t = text
    while (t.length > 1 && g.measureText(t).width > room) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`
    g.fillText(t, left, y)
    return left + g.measureText(t).width
  }
  // The name, the address and where the figures come from
  const foot = (brand: string, site: string, source: string) => {
    g.fillStyle = EDGE
    g.fillRect(x, 566, right - x, 1)
    const after = write(brand, x, 600, `700 condensed 22px ${HEAD}`, INK)
    write(site, after + 18, 599, `400 17px ${MONO}`, INK)
    g.font = `400 17px ${MONO}`
    space(g.font)
    write(source, right - g.measureText(source).width, 599, g.font, SOFT)
  }
  return { out, g, x, right, space, write, foot }
}

export async function picture(c: Card): Promise<HTMLCanvasElement> {
  const { out, g, x, right, space, write, foot } = await blank()
  write(c.company, x, 74, `400 22px ${MONO}`, SOFT)
  let size = 52
  const big = () => `700 condensed ${size}px ${HEAD}` // reading g.font back would lose the narrow shape
  do { g.font = big(); space(big()) } while (g.measureText(c.question).width > right - x && (size -= 2) > 30)
  write(c.question, x, 134, big(), INK)
  const after = write(c.answer, x, 246, `700 condensed 92px ${HEAD}`, INK)
  write(c.of, after + 18, 246, `700 condensed 36px ${HEAD}`, INK)
  const end = write(`${c.detail}  `, x, 292, `400 21px ${MONO}`, SOFT)
  write(c.move.text, end, 292, `400 21px ${MONO}`, c.move.up === null ? SOFT : c.move.up ? UP : DOWN)
  // The line, on its own scale
  const [top, low] = [330, 440]
  const [min, max] = [Math.min(...c.line), Math.max(...c.line)]
  const at = (v: number, i: number): [number, number] => [x + (i / Math.max(1, c.line.length - 1)) * (right - x), max - min < 1e-4 ? (top + low) / 2 : low - ((v - min) / (max - min)) * (low - top)]
  if (c.line.length > 1) {
    g.beginPath()
    c.line.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](...at(v, i)))
    g.strokeStyle = INK
    g.lineWidth = 3
    g.lineJoin = 'round'
    g.stroke()
    g.lineTo(right, low + 16)
    g.lineTo(x, low + 16)
    const fade = g.createLinearGradient(0, top, 0, low + 16)
    fade.addColorStop(0, 'rgb(255 255 255 / 0.2)')
    fade.addColorStop(1, 'rgb(255 255 255 / 0)')
    g.fillStyle = fade
    g.fill()
  }
  // The whole token, drawn to scale
  let left = x
  for (const [i, p] of c.parts.entries()) {
    const wide = p.share * (right - x - 4 * (c.parts.length - 1))
    g.fillStyle = FILLS[Math.min(i, 4)]
    g.beginPath()
    g.roundRect(left, 482, Math.max(2, wide), 30, 5)
    g.fill()
    if (wide > 70 || (p.on && wide > 30)) write(p.name, left, 540, `${p.on ? 500 : 400} 17px ${MONO}`, p.on ? INK : SOFT, wide - 6)
    left += wide + 4
  }
  foot(c.brand, c.site, c.source)
  return out
}

export type WeekCard = { title: string; dates: string; top: { answer: string; of: string; move: Card['move'] } | null; markets: { name: string; parts: { name: string; share: number }[] }[]; more: number; source: string; brand: string; site: string }
/** The weekly report as a picture: the biggest change and up to four markets. */
export async function weekPicture(c: WeekCard): Promise<HTMLCanvasElement> {
  const { out, g, x, right, write, foot } = await blank()
  write(c.title, x, 92, `700 condensed 52px ${HEAD}`, INK)
  write(c.dates, x, 128, `400 20px ${MONO}`, SOFT)
  if (c.top) {
    const a = write(c.top.answer, x, 218, `700 condensed 72px ${HEAD}`, INK)
    const b = write(c.top.of, a + 16, 218, `700 condensed 32px ${HEAD}`, INK, right - a - 330)
    write(c.top.move.text, b + 24, 216, `400 19px ${MONO}`, c.top.move.up ? UP : DOWN)
  } else write('No part changed in price.', x, 210, `700 condensed 36px ${HEAD}`, INK)
  const bar = x + 190
  c.markets.slice(0, 4).forEach((m, row) => {
    const y = 258 + row * 72
    write(m.name, x, y + 24, `700 condensed 24px ${HEAD}`, INK, 174)
    let left = bar
    for (const [i, p] of m.parts.entries()) {
      const wide = p.share * (right - bar - 4 * (m.parts.length - 1))
      g.fillStyle = FILLS[Math.min(i, 4)]
      g.beginPath()
      g.roundRect(left, y, Math.max(2, wide), 32, 5)
      g.fill()
      const share = `${Math.round(p.share * 100)}%`
      if (wide > 54) write(share, left + 10, y + 22, `500 16px ${MONO}`, i < 3 ? '#0f0f0f' : '#ffffff')
      if (wide > 70) write(p.name, left, y + 53, `400 16px ${MONO}`, SOFT, wide - 8)
      left += wide + 4
    }
  })
  if (c.more > 0) write(`and ${c.more} more`, x, 556, `400 16px ${MONO}`, SOFT)
  foot(c.brand, c.site, c.source)
  return out
}
