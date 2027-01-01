import { Link } from 'react-router'
import { D, explorer, IS_TEST } from '../lib/config.ts'
import { useRisk, useSettings } from '../lib/data.ts'
import { ago, usd } from '../lib/format.ts'

export default function Help() {
  const { data: s } = useSettings()
  const risk = useRisk()
  const contracts = [['Hub (holds all deposits)', D.hub], ['Dollar trading', D.zap], ['Contest', D.contest], ...(D.desk ? [['Test money desk', D.desk]] : [])] as [string, string][]
  return (
    <>
      <header className="head"><div><h1>Help</h1><p>How it works, what it costs, and what can go wrong.</p></div></header>
      <div className="sections">
        <section className="card"><h2>Start here</h2>
          <ol className="steps">
            <li><div><h3>Connect a wallet</h3><p className="muted">Any browser wallet works. There is no sign-up and no approval.</p></div></li>
            {IS_TEST && <li><div><h3>Get test money</h3><p className="muted"><Link to="/test-money" viewTransition>Claim free test ETH and test dollars.</Link></p></div></li>}
            {!IS_TEST && <li><div><h3>Have ETH on Robinhood Chain</h3><p className="muted">You need a little for network fees. You can trade with ETH itself, with USDG, or with a token that a market splits.</p></div></li>}
            <li><div><h3>Buy a part, or split a token</h3><p className="muted">Buy the part you believe in, or deposit a token and receive every part.</p></div></li>
            <li><div><h3>Withdraw</h3><p className="muted">Sell a part, or return a full set to get the token back.</p></div></li>
          </ol>
        </section>
        <section className="card"><h2>Costs and limits</h2>
          <dl className="lines">
            <div><dt>Trading fee</dt><dd>{s ? `${s.feeBps / 100}%, paid to market funders` : '–'}</dd></div>
            <div><dt>Splitting and joining full sets</dt><dd>Free</dd></div>
            <div><dt>Network fee</dt><dd>Paid by you, in ETH</dd></div>
            <div><dt>Deposit limit for one wallet</dt><dd>{s ? usd(s.walletCap) : '–'}</dd></div>
            <div><dt>Deposit limit for everyone</dt><dd>{s ? usd(s.totalCap) : '–'}</dd></div>
          </dl>
          <p className="hint">The deposit limit counts what you put in minus what you took out, at today’s price.</p>
        </section>
      </div>
      <section className="card"><h2>Questions</h2>
        <div>
          <details><summary>What is a part?</summary><div>Each market divides one token, such as one Tesla token, into named parts. Parts are ordinary tokens in your own wallet. Their prices always add up to the price of the whole token. A part is a trading unit. It is not a legal claim on a company, a division or its profits.</div></details>
          <details><summary>What decides a part’s price?</summary><div>Only trading. Buying a part raises its share and lowers the others. The names describe an idea, but nothing forces a price to follow a company’s results.</div></details>
          <details id="holds"><summary>Why was my withdrawal held for 48 hours?</summary><div>Withdrawals are normally paid at once. They wait for up to 48 hours if they come less than 60 seconds after a deposit, come from an unknown smart contract, come from a wallet flagged by a risk check, or if a token’s code changes or most of it leaves within an hour. Held money is queued, never cancelled. Your portfolio shows the reason and the exact time, and the hold ends by itself. To find flagged wallets, we send the public addresses that trade here to GoPlus, a security data service.</div></details>
          {!IS_TEST && <details><summary>How do I get money onto Robinhood Chain?</summary><div>Move ETH or USDG there with a wallet or bridge that supports Robinhood Chain, and check the address and network before sending. Start with a small amount. Robinhood Chain is a different network from Ethereum, even though your address looks the same on both.</div></details>}
          {!IS_TEST && <details><summary>What happens when I pay with USDG?</summary><div>KyberSwap, an outside exchange, swaps your USDG for the market’s token in the same transaction. If you receive less than the limit you chose, everything is undone and only the network fee is spent. The cost shown includes the exchange. To get a price, your browser sends KyberSwap the token and the amount. <a href="https://kyberswap.com" target="_blank" rel="noreferrer">KyberSwap’s own terms</a> apply, and they exclude some countries.</div></details>}
          {!IS_TEST && <details><summary>Who may use Stock Tokens?</summary><div>Stock Tokens are not offered to US persons, or in the US, Canada, the UK, Switzerland and some other countries. <a href="https://robinhood.com/rhj/stocktokens/" target="_blank" rel="noreferrer">Check the issuer’s rules</a> for where you live. We ask you to confirm this before you put money into a stock market. Selling and withdrawing are always open.</div></details>}
          <details><summary>What does funding a market mean?</summary><div>Trading needs money in the market. Funders provide it and share every trading fee. In return they take the other side of each trade, so they can end up with more of the parts that fell. Fees may not make up for that.</div></details>
          <details><summary>What happens with dividends and stock splits?</summary><div>The issuer changes how many shares stand behind each stock token. Your number of parts stays the same, and every part benefits equally.</div></details>
          <details><summary>What can the platform’s owner do?</summary><div>The owner can stop new deposits, change limits, and set the trading fee up to a maximum of 1%. The owner cannot take, move or freeze your money, or stop withdrawals. A separate safety key can start one 48-hour hold on a wallet or token, but cannot repeat it for 7 days.</div></details>
          <details><summary>What are the risks?</summary><div>The contracts have not been audited, so a mistake in them could lose deposits. Prices can move against you, and small markets move quickly. The issuer of a stock token can pause it, block an address or change its code. {IS_TEST ? 'This version uses test money, so nothing here has real value.' : 'Only use money you can afford to lose.'}</div></details>
        </div>
      </section>
      <section className="card"><h2>Contracts</h2>
        <dl className="lines">{contracts.map(([n, a]) => <div key={a} style={{ flexWrap: 'wrap' }}><dt>{n}</dt><dd style={{ overflowWrap: 'anywhere' }}>{explorer(`address/${a}`) ? <a href={explorer(`address/${a}`)!} target="_blank" rel="noreferrer">{a}</a> : a}</dd></div>)}</dl>
        {risk.data && <p className="hint">Last outside risk check: {ago(Date.parse(risk.data.at))}. {risk.data.assets.every((x) => x.codeUnchanged !== false) ? 'No token code has changed since it was approved.' : 'At least one token’s code has changed since it was approved.'}</p>}
      </section>
    </>
  )
}
