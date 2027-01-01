import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, useRouteError } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from './App.tsx'
import { Button, LinkButton } from './components/ui.tsx'
import { BASE } from './lib/config.ts'
import { queryClient } from './lib/query.ts'
import { startWallets } from './lib/wallet.ts'
import { page, PAGES } from './pages.tsx'
import './styles.css'

function Broken() {
  console.error(useRouteError())
  return <div className="page"><div className="card"><h1>Something went wrong</h1><p>Your money is not affected. It is held by the contracts, not by this page.</p><div className="row"><Button type="button" className="btn main-action" onClick={() => location.reload()}>Reload</Button><LinkButton className="btn" to="/markets" reloadDocument>See all markets</LinkButton></div></div></div>
}
startWallets()
// Safari's engine crashed in 6 of 36 test runs when a link was used during the short fade between pages, and in none without it.
if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome\/|Chromium\//.test(navigator.userAgent)) Reflect.deleteProperty(Document.prototype, 'startViewTransition')
const router = createBrowserRouter([
  {
    element: <App />, errorElement: <Broken />,
    children: [
      { index: true, element: PAGES['/'] },
      ...Object.entries(PAGES).filter(([path]) => path !== '/').map(([path, element]) => ({ path: path.slice(1), element })),
      { path: 'market/:id', element: page(() => import('./pages/Market.tsx')) },
      { path: 'worth/:id', element: page(() => import('./pages/Worth.tsx')) },
      { path: '*', element: page(() => import('./pages/NotFound.tsx')) },
    ],
  },
], { basename: BASE || '/' })
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider></StrictMode>)
