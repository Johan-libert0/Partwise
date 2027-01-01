// Draws a part of the site into a picture, so that the liquid page change can bend the real pages.
// The browser itself does the drawing: the page's own elements and styles go into an SVG image. Nothing leaves the device.

let sheet: Promise<string> | null = null
const base64 = (b: ArrayBuffer) => {
  let s = ''
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x)
  return btoa(s)
}
/** The site's styles as text. Pictures cannot load files, so the fonts are written into it. ":root" becomes ".snap-root". */
export const styles = () => (sheet ??= (async () => {
  let css = ''
  for (const s of document.styleSheets) for (const r of s.cssRules) {
    let t = r.cssText
    if (r instanceof CSSFontFaceRule) {
      const file = /url\("?([^")]+\.woff2)"?\)/.exec(t)?.[1]
      if (!file) continue
      const data = base64(await (await fetch(new URL(file, s.href ?? location.href))).arrayBuffer())
      t = t.replace(/src:[^;]+;/, `src: url("data:font/woff2;base64,${data}") format("woff2");`)
    }
    css += `${t.replaceAll(':root', '.snap-root')}\n`
  }
  // A picture has no time: entrances would be caught at their first, invisible moment.
  return css
})().catch((e) => { sheet = null; throw e }))
// Links in a picture are not links to the browser, so it would leave out their usual underline.
export const STILL = ':where(a[href]) { text-decoration-line: underline; } .snap-root, .top { background: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }'

/** A still copy of the shell as it looks at this moment, with what only exists on screen written into it. */
function still(shell: HTMLElement, scrolled: number, height: number) {
  const copy = shell.cloneNode(true) as HTMLElement
  const [a, b] = [shell, copy].map((r) => [...r.querySelectorAll<HTMLElement>('*')])
  const gone: Element[] = []
  for (const [i, el] of a.entries()) {
    const to = b[i]
    if (el.matches('.main .wave-part')) gone.push(to)
    else if (el instanceof HTMLCanvasElement) {
      const img = document.createElement('img')
      img.className = el.className
      img.style.cssText = el.style.cssText
      if (el.matches('.side > .wave-part')) img.style.cssText += ';position:absolute;inset:0;width:100%;height:100%' // nothing is fixed to the screen in a picture
      img.src = el.width && el.height ? el.toDataURL() : ''
      to.replaceWith(img)
    } else if (el instanceof HTMLInputElement) to.setAttribute('value', el.value)
    else if (el instanceof HTMLTextAreaElement) to.textContent = el.value
    else if (el instanceof HTMLOptionElement) to.toggleAttribute('selected', el.selected)
    else if (el.matches('.jobs, dialog, .skip, .scrim')) gone.push(to)
    else if (el.matches('.side, .top, .two > aside')) {
      const look = getComputedStyle(el)
      if (look.visibility === 'hidden') gone.push(to)
      else if (look.position === 'sticky') { // nothing scrolls in a picture, so put it where it is now
        to.style.position = 'relative'
        to.style.top = `${el.matches('aside') ? el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top : scrolled}px`
      }
    } else if (el.parentElement?.matches('.page')) { // out of sight: keep the space, skip the drawing
      const box = el.getBoundingClientRect()
      if (box.bottom < -60 || box.top > height + 60) {
        const space = document.createElement('div')
        space.style.cssText = `height:${box.height}px;flex:none`
        to.replaceWith(space)
      }
    }
  }
  // The picture has no background: the lines behind it keep moving. So what has scrolled under the top bar is cut off here.
  const bar = shell.querySelector('.top')?.getBoundingClientRect().bottom ?? 0
  for (const name of ['.page', '.foot']) {
    const [el, to] = [shell, copy].map((r) => r.querySelector<HTMLElement>(`.main > ${name}`))
    const cut = el ? bar - el.getBoundingClientRect().top : 0
    if (cut > 0) to!.style.clipPath = `inset(${cut}px -99px -99px -99px)`
  }
  for (const el of gone) el.remove()
  return copy
}

export async function snapshot(shell: HTMLElement, scrolled: number): Promise<HTMLCanvasElement> {
  const css = await styles()
  // Not clientWidth: on a page too short to scroll that includes the space kept free for the scrollbar.
  const [w, h, wide] = [Math.round(document.documentElement.getBoundingClientRect().width), window.innerHeight, window.innerWidth]
  const xml = new XMLSerializer().serializeToString(still(shell, scrolled, h))
  const theme = document.documentElement.dataset.theme
  const text = `${css}${STILL}`.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${h}"><foreignObject width="${wide}" height="${h}"><html xmlns="http://www.w3.org/1999/xhtml" class="snap-root"${theme ? ` data-theme="${theme}"` : ''}><head><style>${text}</style></head><body><div style="width:${w}px;height:${h}px;overflow:hidden"><div style="margin-top:${-scrolled}px">${xml}</div></div></body></html></foreignObject></svg>`
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  const out = document.createElement('canvas')
  const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5_000_000 / (w * h)))
  out.width = Math.round(w * scale)
  out.height = Math.round(h * scale)
  const g = out.getContext('2d')!
  const draw = () => {
    g.clearRect(0, 0, out.width, out.height)
    g.drawImage(img, 0, 0, wide * scale, h * scale)
  }
  draw()
  if (!warm) { // the first time, Safari's engine reports the picture as ready a moment before its fonts are
    await new Promise((ok) => setTimeout(ok, 160))
    draw()
    warm = true
  }
  return out
}
let warm = false
