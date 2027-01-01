import { defineConfig, devices } from '@playwright/test'

// Needs a local test chain with practice markets (see docs/SETUP.md).
// ENGINE: msedge (default) or chrome (installed browsers), firefox or webkit (run "npx playwright install firefox webkit" once), iphone or android.
const engine = process.env.ENGINE ?? 'msedge'
const phone = engine === 'iphone' ? devices['iPhone 15'] : engine === 'android' ? devices['Pixel 7'] : null
const kind = engine === 'firefox' ? { browserName: 'firefox' as const } : engine === 'webkit' ? { browserName: 'webkit' as const }
  : phone ? { ...phone, ...(engine === 'android' ? { channel: 'msedge' } : {}) } : { channel: engine }
const port = process.env.PORT ?? '4173'
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { viewport: { width: 1440, height: 900 }, screenshot: 'only-on-failure', contextOptions: { reducedMotion: 'reduce' }, ...kind, baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: 'pages', testMatch: ['pages.spec.ts', 'flow.spec.ts', 'worth.spec.ts', 'proof.spec.ts'], fullyParallel: true },
    { name: 'actions', testMatch: 'actions.spec.ts', fullyParallel: false },
    // The switch between real and test money, on a site with both versions.
    { name: 'switch', testMatch: ['switch.spec.ts', 'waves.spec.ts'], fullyParallel: true },
    // Version 2.0 on a private copy of the real network (see docs/SETUP.md).
    { name: 'real', testMatch: 'real.spec.ts', fullyParallel: false },
  ],
  workers: 3,
  webServer: { command: `npx vite preview --port ${port} --strictPort --host 127.0.0.1`, env: { VITE_NETWORK: process.env.VITE_NETWORK ?? 'local' }, url: `http://127.0.0.1:${port}`, reuseExistingServer: true },
})
