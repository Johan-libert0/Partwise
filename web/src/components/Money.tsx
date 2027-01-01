// Switches between the two versions of the site: real money and test money. It is shown in the menu and at the top.
import { useSyncExternalStore } from 'react'
import { BASE, BOTH, IS_TEST, TEST_PATH } from '../lib/config.ts'
import { askAfterLoad } from '../lib/wallet.ts'
import { Button, Modal } from './ui.tsx'

let asking = false
const subs = new Set<() => void>()
const ask = (v: boolean) => {
  asking = v
  subs.forEach((f) => f())
}

/** Opens the same page of the other version, or Markets for the pages that only mean something in this one. */
function change() {
  const path = window.location.pathname.slice(BASE.length) || '/'
  const to = /^\/(market|worth|test-money|admin)(\/|$)/i.test(path) ? '/markets' : path
  askAfterLoad()
  window.location.assign(BASE ? to : TEST_PATH + (to === '/' ? '' : to))
}

export function MoneySwitch({ top }: { top?: boolean }) {
  if (!BOTH) return null
  const choice = (word: string, on: boolean, go: () => void) => (
    <button type="button" aria-pressed={on} aria-label={`${word} money`} onClick={() => !on && go()}>{word}{top ? <span className="long">&nbsp;money</span> : ' money'}</button>
  )
  return <div className="tabs money" role="group" aria-label="Real or test money">{choice('Real', !IS_TEST, () => ask(true))}{choice('Test', IS_TEST, change)}</div>
}

/** Asked every time before real money. Going to test money needs no question. */
export function MoneyQuestion() {
  const open = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => asking)
  if (!BOTH) return null
  return (
    <Modal open={open} onClose={() => ask(false)} title="You are switching to real money" ask>
      <p>Trades here use real ETH and tokens on Robinhood Chain.</p>
      <div className="row wrap"><Button className="btn" onClick={change}>Continue</Button><Button className="btn" onClick={() => ask(false)}>Cancel</Button></div>
    </Modal>
  )
}
