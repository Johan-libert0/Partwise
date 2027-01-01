import react from '@vitejs/plugin-react'
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  // One version, or both joined by "+": real money first, then test money, which is then served under /test.
  const names = (env.VITE_NETWORK || 'mainnet+testnet').split('+')
  const dataUrl = env.VITE_DATA_URL ?? ''
  const deployments = names.map((name) => {
    const file = new URL(`../shared/deployments/${name}.json`, import.meta.url)
    if (!existsSync(file)) throw new Error(`shared/deployments/${name}.json is missing. Deploy the contracts first.`)
    return JSON.parse(readFileSync(file, 'utf8')) as { network: string; exchange?: string }
  })
  if (names.length > 2 || (names.length === 2 && (deployments[0].network !== 'mainnet' || deployments[1].network === 'mainnet'))) throw new Error('VITE_NETWORK takes one version, or real money first and test money second: mainnet+testnet')
  const connect = ["'self'", ...(deployments.every((d) => d.network === 'mainnet') ? [] : ['https://rpc.testnet.chain.robinhood.com']), 'https://rpc.mainnet.chain.robinhood.com']
  if (deployments.some((d) => d.exchange)) connect.push('https://aggregator-api.kyberswap.com')
  if (names.includes('local')) connect.push('http://127.0.0.1:8545')
  if (env.VITE_RPC_URL) connect.push(new URL(env.VITE_RPC_URL).origin)
  if (dataUrl) connect.push(new URL(dataUrl).origin)
  // Fonts written into the page as text are needed for the page pictures (lib/snapshot.ts): Safari applies these rules to them too.
  const policy = `default-src 'self'; connect-src ${connect.join(' ')}; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`
  let out = 'dist'
  return {
    plugins: [
      react(),
      {
        name: 'site',
        configResolved(c) { out = c.build.outDir },
        transformIndexHtml: { order: 'pre', handler: (html, ctx) => (ctx.server ? html : html.replace('<!--policy-->', `<meta http-equiv="Content-Security-Policy" content="${policy}">`)) },
        // Lets any static host serve deep links such as /market/3.
        closeBundle() {
          if (existsSync(join(out, 'index.html'))) copyFileSync(join(out, 'index.html'), join(out, '404.html'))
        },
      },
    ],
    define: { __DEPLOYMENTS__: JSON.stringify(deployments) },
    server: { fs: { allow: ['..'] } },
    build: { target: 'es2022', assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined), // fonts stay separate files that the browser can keep
      chunkSizeWarningLimit: 600 },
    test: { include: ['test/**/*.test.ts'], environment: 'node' },
  }
})
