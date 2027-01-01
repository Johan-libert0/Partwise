import { Activity01Icon, Calendar03Icon, ChartBarBigIcon, DashboardSquare01Icon, DropletIcon, ChampionIcon, HelpCircleIcon, News01Icon, PlusSignIcon, SecurityCheckIcon, Settings02Icon, Wallet01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Suspense, useEffect, useMemo, useState, type ReactNode, useSyncExternalStore } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router'
import BranchedMenu, { type MenuIcon, type MenuSection } from './components/BranchedMenu.jsx'
import { Jobs } from './components/Jobs.tsx'
import { MoneyQuestion, MoneySwitch } from './components/Money.tsx'
import LiquidPages from './components/LiquidPages.tsx'
import { Icon, Skeleton } from './components/ui.tsx'
import { WalletButton } from './components/Wallet.tsx'
import { Lines, Waves } from './components/Waves.tsx'
import { BASE, BRAND, CHAIN, D, IS_TEST, X_URL } from './lib/config.ts'
import { useSettings } from './lib/data.ts'
import { useWallet } from './lib/wallet.ts'
import { PAGES } from './pages.tsx'

const page = (path: string, label: string, icon: MenuIcon) => ({ value: path, href: BASE + path, label, icon })
const SECTIONS: MenuSection[] = [
  { label: 'Trade', children: [page('/markets', 'Markets', DashboardSquare01Icon), page('/portfolio', 'Portfolio', Wallet01Icon), page('/activity', 'Activity', Activity01Icon), page('/create', 'Create market', PlusSignIcon)] },
  { label: 'Explore', children: [page('/news', 'News', News01Icon), page('/report', 'Weekly report', Calendar03Icon), page('/leaderboard', 'Leaderboard', ChartBarBigIcon), page('/contest', 'Contest', ChampionIcon), page('/proof', 'Live proof', SecurityCheckIcon)] },
  { label: 'Support', children: [...(D.desk ? [page('/test-money', 'Get test money', DropletIcon)] : []), page('/help', 'Help', HelpCircleIcon)] },
]
const OWNER: MenuSection = { label: 'Owner', children: [page('/admin', 'Owner settings', Settings02Icon)] }
const ALL_OPEN = [0, 1, 2, 3]
const TITLES: Record<string, string> = Object.fromEntries(SECTIONS.flatMap((g) => g.children).map((i) => [i.value, i.label]))

const phone = window.matchMedia('(max-width: 720px)')
const usePhone = () => useSyncExternalStore((f) => (phone.addEventListener('change', f), () => phone.removeEventListener('change', f)), () => phone.matches)

export const Logo = () => <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="3" width="15" height="26" rx="3" fill="currentColor" /><rect x="20" y="3" width="9" height="12" rx="3" fill="currentColor" opacity="0.65" /><rect x="20" y="17" width="9" height="12" rx="3" fill="currentColor" opacity="0.4" /></svg>

const XMark = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>

const saved = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* optional */ } }

export default function App() {
  const [small, setSmall] = useState(saved('side') === 'small')
  const [open, setOpen] = useState(false)
  const [unfolded, setUnfolded] = useState(ALL_OPEN)
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const { pathname } = useLocation()
  const go = useNavigate()
  const isPhone = usePhone()
  const { address } = useWallet()
  const settings = useSettings()
  const isOwner = !!address && settings.data?.owner.toLowerCase() === address.toLowerCase()
  const sections = useMemo(() => (isOwner ? [...SECTIONS, OWNER] : SECTIONS), [isOwner])
  // The order for scrolling from page to page: the front page, then the menu from top to bottom. A single market and its questions belong to Markets.
  const order = useMemo(() => ['/', ...sections.flatMap((g) => g.children.map((i) => i.value))], [sections])
  const market = /^\/(market|worth)\//.test(pathname)
  const at = order.indexOf(market ? '/markets' : pathname)
  const next = at < 0 ? undefined : order[at + 1]
  const prev = at < 0 ? undefined : market ? '/markets' : order[at - 1]
  useEffect(() => {
    setOpen(false)
    document.title = pathname === '/' ? `${BRAND} · Split a stock. Trade its parts.` : `${TITLES[pathname] ?? (pathname.startsWith('/market/') ? 'Market' : pathname.startsWith('/worth/') ? 'What is it worth?' : pathname === '/admin' ? 'Owner settings' : 'Page not found')} · ${BRAND}`
  }, [pathname])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  const theme = () => {
    const next = !dark
    setDark(next)
    if (next) document.documentElement.dataset.theme = 'dark'
    else delete document.documentElement.dataset.theme
    save('theme', next ? 'dark' : 'light')
  }
  // On wide screens the button folds the sidebar. On tablets it opens it over the page.
  const fold = () => {
    if (window.matchMedia('(max-width: 1100px)').matches) setOpen(!open)
    else {
      setSmall(!small)
      save('side', small ? 'full' : 'small')
    }
  }
  const ok = !settings.isError
  const shell = (path: string, page: ReactNode, still: boolean) => (
    <div className="shell" data-small={small} data-open={open}>
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side" aria-label="Menu">
        <Lines dark />
        <Link to="/" className="logo" aria-label={`${BRAND} home`} viewTransition><Logo /><span className="label">{BRAND}</span></Link>
        <BranchedMenu
          className="full-nav" label="Main" items={sections} active={path} defaultOpen={unfolded} onToggle={(i, on) => setUnfolded((now) => (on ? [...now, i] : now.filter((x) => x !== i)))}
          onSelect={(to) => { setOpen(false); void go(to, { viewTransition: true }) }}
          color="#f5f5f5" accentColor="#f5f5f5" lineColor="#3f3f46" width={240} rowHeight={isPhone ? 44 : 36} indent={40} trunk={14} radius={10} lineWidth={1.5}
          fontSize={isPhone ? 15 : 13} drawDuration={400} foldDuration={300}
        />
        <nav className="rail" aria-label="Main">
          {sections.map((g) => <div key={g.label}>{g.children.map((i) => <Link key={i.value} to={i.value} viewTransition title={i.label} aria-label={i.label} aria-current={i.value === path ? 'page' : undefined}><HugeiconsIcon icon={i.icon!} size={22} strokeWidth={1.8} /></Link>)}</div>)}
        </nav>
        <div className="side-foot">
          <MoneySwitch />
          <div className="net" data-ok={ok} title={CHAIN.name}><span className="dot" aria-hidden="true" /><span className="net-text">{ok ? CHAIN.name : 'Network not answering'}</span></div>
          <div className="side-tools">
            <button type="button" className="icon-btn" onClick={theme} aria-label={dark ? 'Use light colours' : 'Use dark colours'}><Icon name={dark ? 'sun' : 'moon'} /></button>
            <button type="button" className="icon-btn" onClick={fold} aria-label={open || !small ? 'Shrink or expand the menu' : 'Expand the menu'}><Icon name="fold" /></button>
            {X_URL ? <a className="icon-btn" href={X_URL} target="_blank" rel="noreferrer" aria-label={`${BRAND} on X`}><XMark /></a> : <span className="icon-btn" role="img" aria-label="X"><XMark /></span>}
          </div>
        </div>
      </aside>
      <button type="button" className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
      <div className="main">
        <header className="top">
          {!still && <Lines />}
          <button type="button" className="icon-btn only-small" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><Icon name="menu" /></button>
          <Link to="/" className="logo only-small" aria-label={`${BRAND} home`} viewTransition><Logo /></Link>
          <MoneySwitch top />
          <WalletButton still={still} />
        </header>
        <main className="page" id="main" tabIndex={-1} style={{ outline: 'none' }}><Suspense fallback={<Skeleton h={420} />}>{page}</Suspense></main>
        <footer className="foot"><p>{IS_TEST ? `Version 1 runs on ${CHAIN.name} with test money. Nothing here has real value.` : 'The contracts are not audited. Only use money you can afford to lose.'}</p><p>Independent project. Not affiliated with Robinhood or with any company named here.</p></footer>
      </div>
    </div>
  )
  return (
    <>
      <Waves light={!dark} />
      {shell(pathname, <Outlet />, false)}
      <LiquidPages path={pathname} next={next} prev={prev} look={`${dark}|${small}|${address}|${unfolded}`} preview={(path) => shell(path, PAGES[path], true)} />
      <Jobs />
      <MoneyQuestion />
      <ScrollRestoration />
    </>
  )
}
