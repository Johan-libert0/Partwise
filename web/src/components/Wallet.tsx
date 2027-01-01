import { useState, useSyncExternalStore } from 'react'
import { CHAIN, explorer, IS_TEST } from '../lib/config.ts'
import { short } from '../lib/format.ts'
import { explain } from '../lib/tx.ts'
import { connect, disconnect, switchNetwork, useWallet } from '../lib/wallet.ts'
import { AButton, Button, Icon, Modal, Note } from './ui.tsx'

let open = false
const subs = new Set<() => void>()
export const askToConnect = (v = true) => {
  open = v
  subs.forEach((f) => f())
}
const useOpen = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => open)

/** `still`: only the look, for a picture of the page. */
export function WalletButton({ still = false }: { still?: boolean }) {
  const w = useWallet()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const show = useOpen()
  const close = () => {
    askToConnect(false)
    setError(null)
  }
  const wrong = w.address && w.chainId !== CHAIN.id
  const phone = /Android|iPhone|iPad/i.test(navigator.userAgent)
  const here = window.location.host + window.location.pathname
  return (
    <>
      {wrong && <Button type="button" className="btn switch" onClick={() => switchNetwork().catch(() => {})}>Switch network</Button>}
      <Button type="button" className={`btn ${w.address ? '' : 'main-action'}`} onClick={() => askToConnect()}>{w.address ? short(w.address) : 'Connect wallet'}</Button>
      {!still && <Modal open={show} onClose={close} title={w.address ? 'Your wallet' : 'Connect a wallet'}>
        {w.address ? (
          <>
            <p className="strong" style={{ overflowWrap: 'anywhere' }}>{w.address}</p>
            <p className="muted small">{wrong ? `This wallet is on another network. Switch to ${CHAIN.name} to trade.` : `Connected to ${CHAIN.name}. You are registered automatically.`}</p>
            <div className="row wrap">
              <Button type="button" className="btn" onClick={() => navigator.clipboard.writeText(w.address!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})}>{copied ? 'Copied' : 'Copy address'}</Button>
              {explorer(`address/${w.address}`) && <AButton className="btn" href={explorer(`address/${w.address}`)!} target="_blank" rel="noreferrer">View on explorer</AButton>}
              <Button type="button" className="btn" onClick={() => { disconnect(); close() }}>Disconnect</Button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">Connecting only shares your public address. It costs nothing and cannot move your money.</p>
            <div className="stack">
              {w.found.map((f) => (
                <button key={f.id} type="button" className="wallet-row" disabled={!!w.connecting} onClick={() => { setError(null); connect(f).then(close, (e) => setError(explain(e))) }}>
                  {f.icon ? <img src={f.icon} alt="" /> : <Icon name="portfolio" size={28} />}<span className="grow" style={{ textAlign: 'left' }}>{f.name}</span>
                  <span className="muted small">{w.connecting === f.id ? 'Check your wallet…' : 'Installed'}</span>
                </button>
              ))}
              {w.found.length === 0 && (
                <>
                  <Note>{phone ? 'Open this site inside your wallet’s own browser to connect.' : 'No wallet was found in this browser. Install one, then reload this page.'}</Note>
                  {phone && <a className="wallet-row" href={`https://metamask.app.link/dapp/${here}`}>Open in MetaMask</a>}
                  <a className="wallet-row" href="https://metamask.io/download" target="_blank" rel="noreferrer"><span className="grow">Get MetaMask</span><Icon name="out" size={18} /></a>
                  <a className="wallet-row" href="https://rabby.io" target="_blank" rel="noreferrer"><span className="grow">Get Rabby</span><Icon name="out" size={18} /></a>
                </>
              )}
            </div>
            {error && <p className="bad" role="alert">{error}</p>}
            {IS_TEST && <p className="hint">This version uses test money only. A separate wallet for testing is a good idea.</p>}
          </>
        )}
      </Modal>}
    </>
  )
}
