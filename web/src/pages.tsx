import { lazy, type ReactNode } from 'react'
import Home from './pages/Home.tsx'

export const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const Page = lazy(load)
  return <Page />
}
/** The page behind each address, for the router and for the liquid page change. */
export const PAGES: Record<string, ReactNode> = {
  '/': <Home />,
  '/markets': page(() => import('./pages/Markets.tsx')),
  '/portfolio': page(() => import('./pages/Portfolio.tsx')),
  '/activity': page(() => import('./pages/Activity.tsx')),
  '/news': page(() => import('./pages/News.tsx')),
  '/report': page(() => import('./pages/Report.tsx')),
  '/leaderboard': page(() => import('./pages/Leaderboard.tsx')),
  '/contest': page(() => import('./pages/Contest.tsx')),
  '/proof': page(() => import('./pages/Proof.tsx')),
  '/create': page(() => import('./pages/Create.tsx')),
  '/test-money': page(() => import('./pages/TestMoney.tsx')),
  '/help': page(() => import('./pages/Help.tsx')),
  '/admin': page(() => import('./pages/Admin.tsx')),
}
