# Technical reference

## How it fits together
```
Browser ── reads and writes ──> Robinhood Chain (Hub, Zap, Contest)
   ├────── reads only ────────> Chainlink price feeds on the real Robinhood Chain
   └────── reads files ───────> "data" branch <── GitHub Actions job every ~15 min
```
The network is the database. The site reads the Hub's events once, keeps them in the browser, and then asks only for new ones. If the job stops, news and outside prices go stale, but trading continues.

## Contracts
| Contract | Job |
|---|---|
| `Hub` | Holds every deposit. Markets, trades, full sets, funding, fees, limits, holds |
| `PartToken` | One ERC-20 token per part, 18 decimals, minted and burned only by the Hub |
| `Pricing` | The pricing formula. Rounds against the trader |
| `Zap` | Buy or sell with dollars through approved exchanges. Keeps no money between transactions |
| `Contest` | Contest rounds and entries. Holds no money |
| `testnet/*` | Test dollars, test tokens, test price feeds and the free test desk |

**Pricing.** A weighted constant-product pool of parts. With reserves `r` and weights `w`, a part's share of the token is `(w/r) / Σ(w/r)`, so shares always add up to 100%. A buy mints full sets from the deposit, keeps the wanted part, and trades the rest for more of it.

**Backing.** Every part is matched by deposited tokens: `sets × parts per token` of each part exist, never more. A full set can always be redeemed.

**Fee.** 0.5% by default, at most 1%, all of it to funders.

**Limits.** Net deposits per wallet and in total, in dollars at the reference price. If the price is unavailable, deposits stop and withdrawals continue.

**Holds.** A held withdrawal becomes a ticket with a fixed amount and time (48 hours). `collect` pays it to the wallet that made it. A wallet or token cannot be held again for 7 days.

| Code | Reason | Decided |
|---|---|---|
| 1 | Wallet flagged | By the keeper, after an outside check |
| 2 | Token flagged | By the keeper |
| 3 | Unknown contract calling | On-chain, at once |
| 4 | Withdrawal within 60 seconds of a deposit | On-chain, at once |
| 5 | Over half of a token leaving in an hour, and over 5% of the total limit | On-chain, at once |
| 6 | Token code changed since approval | On-chain, at once |

**Who can do what**

| Key | Can | Cannot |
|---|---|---|
| Owner | List tokens, approve new token code, change limits and fee, stop deposits, choose the keeper and approved exchanges | Move or freeze user money, stop withdrawals |
| Keeper | Start a hold, update test prices | Anything else |

**Dividends and splits.** The stock token's issuer changes how many shares stand behind each token. Token balances do not change, so the Hub's accounting is unaffected and every part benefits equally.

## Data job
`backend/src/job.ts` writes these files. A source that fails is reported in `status.json`, and its last good file is kept.

| File | Source |
|---|---|
| `prices.json` | Chainlink feeds on Robinhood Chain; Robinhood's public price service; DexScreener for 24-hour change |
| `history.json` | GeckoTerminal, two tokens per run |
| `news.json` | Official company feeds and SEC filings. Headline, publisher, link and time only |
| `figures.json` | SEC company data, daily |
| `mood.json`, `launches.json` | alternative.me, Launch Library 2 |
| `risk.json` | On-chain code check, explorer's published-code check, GoPlus wallet check (8 wallets per run, each once a week) |

GoPlus receives the public addresses that trade on the platform. This is stated on the Help page.

## Charts
Every chart is React Bits ActivityRibbon (`web/src/components/ActivityRibbon.jsx`). The changes to the original are listed at the top of that file: scales that need not start at zero, a glide to new data, and a reading that returns to the newest value.

| Chart | Where | Data |
|---|---|---|
| Part | Market page | Its share after every trade, from the Hub's events |
| Stock or crypto price, 24 hours and 7 days | Market page | Chainlink's published rounds, read by the browser; checked every 15 seconds |
| The same, 30 days and all | Market page | Daily closes in `history.json`, then the latest price |
| Trading | Front page, Market, Activity | Hub trades, added up by hour, by a few hours or by day |
| Profit and loss | Portfolio | Replay of the wallet's records at today's token prices. Matches the contracts' own figures for every wallet |

A point shows the last real value before that moment; a flat line means nothing changed. The curve between points is only drawn smoothly. Netflix has no Chainlink feed, so it has daily prices only; so has every token while the feeds cannot be reached.

## "What is it worth?"
`web/src/pages/Worth.tsx`, at `/worth/<market>?part=<number>`, on both versions.

- **Answer, chart and bar** come from the same records as the market page. The change is measured from 30 days ago, or from the opening of a younger market.
- **Minimum:** `MIN_HELD` in `web/src/lib/worth.ts` ($50). Below it the page explains why there is no answer, and the market page does not link to it.
- **Marks:** items in `news.json` for this company. Results come first, then other filings, then news, and never so close that names overlap. Results are recognised by words in the filing's title.
- **The picture** (`web/src/lib/card.ts`, 1200 by 630) is drawn on the device. Nothing is uploaded. The address on it is `SITE` in `web/src/lib/config.ts`.
- Changing between real and test money on this page leads to Markets, because market numbers differ.

## Price against reality
- **Source:** the data file inside each company's newest quarterly or annual report at the SEC (`backend/src/reports.ts`), read once a day. It holds the revenue of each line of business. The moment of the results is the first announcement (form 8-K, item 2.02), or the report itself.
- **Which line is which part** is listed in `shared/segments.ts`: the report's own name, and words that a part's name must contain. A part that fits no line, or more than one, shows "Not reported". "Everything else" gets the remainder only if every other part has a figure.
- Checked on 1 January 2027 for all eight companies. If a company renames a line, its figure disappears until the list is updated; it never shows a wrong one.

## Weekly report
`web/src/pages/Report.tsx`, sums in `week()` in `web/src/lib/worth.ts`. Nothing is stored: the browser compares each part's share now with its share seven days ago, both from the network's own records. Changes that round to 0.0 points count as none. It shares the $50 rule, the bar and the picture window with "What is it worth?" (`web/src/components/Worth.tsx`).

## Live proof
`web/src/pages/Proof.tsx`, sums in `web/src/lib/proof.ts`. All figures are read at one block.

- **Tokens:** the token's own `balanceOf(Hub)` must be at least the Hub's record `getAsset(id).held`.
- **Parts:** for each part, those in wallets (`totalSupply`) plus those in the market (`reserves`) must not exceed the tokens behind the market times parts per token.
- The tokens behind all markets of a token must fit inside what is owed in that token.

## Earnings-week contests
They use the Contest contract that is already deployed, so nothing new had to be published. Each part has a round of its own, titled `pick:<market>:<part>`, and entering it is the pick (`web/src/lib/picks.ts`). A contest is shown when every part has its round. Only a wallet's first pick counts.

- The gain is the change in a part's share between two moments, so a large trade just before the end can change the result in a small market. Before there are prizes, this needs an average over time and a limit on wallets.

## Moving between pages by scrolling
`web/src/components/LiquidPages.tsx` moves between the pages with React Bits LiquidDrag. There are no controls for it: scrolling, swiping or a scrolling key past the end of a page is the control.

- **The liquid** (`liquid.ts`) is the original shader with its formulas and strengths, run along y instead of x. Its two slides are pictures of whole pages. Spring, momentum, duration and thresholds are the original ones: 15% of the screen's height, or a quick flick.
- **The pictures** (`lib/snapshot.ts`): the browser draws the page's own elements and styles from an SVG image. This happens on the device; nothing is sent anywhere. When the reader comes near an end, the neighbouring page is laid out unseen in a closed document tree of its own, photographed and removed. Pictures are renewed when the page, theme, size, menu or wallet changes, and every 45 seconds.
- **The order** comes from the menu's own list in `App.tsx`, after the front page. A single market leads up to Markets and down to the page after it.
- **Address and history:** letting go past the threshold calls the router once. The real page opens under the liquid, which lifts when the page is ready.
- **Not by accident:** a sweep that has just reached the end of a page must persist for 350 ms, or start again, before it moves the page. What is left of a sweep after a change does nothing. Open windows, the phone menu, text fields' keys and lists that can still scroll are left alone.
- Without WebGL, or when the device asks for less motion, scrolling changes the page without the liquid.
- Menu links open pages as before, with a short fade. Safari's engine has no fade, because it could crash there.

## Known limits
- The network's public server limits history searches: 10,000,000 blocks for a request that names one contract, 100,000 otherwise (seen 31 December 2026; about 4 blocks a second, so 29 days and 7 hours). The site and the job ask about one contract at a time, and split a search that is refused (`shared/logs.ts`). A first visit after a year would need about 26 requests.
- **No audit.** The total deposit limit is the most that could be lost to a contract fault.
- The outside wallet check runs on a schedule, so it can miss a wallet that acts between runs. The on-chain rules act at once.
- Contest and leaderboard rankings are worked out in the browser from public records. Prizes would need more protection against one person using many wallets.
- Test prices update when they move more than 1%, and only while the job runs.
- News feeds, checked 30 December 2026 (a reading of the published terms, not legal advice):

| Source | Terms found | Used |
|---|---|---|
| Ethereum Foundation | Creative Commons Attribution 4.0. We name the publisher and link | Yes |
| Bitcoin Core | The site's repository is under the MIT licence | Yes |
| Google, Google Cloud, Google Research, Google DeepMind | Google's general terms. No rule specific to the feeds found | Yes, unconfirmed |
| SpaceX investor site | No feed terms found | Yes, unconfirmed |
| NVIDIA (investor site, newsroom, blog) | Non-commercial use only | No, SEC filings only |
| Amazon | Non-commercial use only | No, SEC filings only |
| PR Newswire | No reuse on another website without written permission | No |
| Tesla | No open news feed | No, SEC filings only |

  Ask Google and SpaceX before V2.0, or remove their lines in `backend/src/news.ts`.

## Background and headings
- **One background for the whole site:** React Bits "Line Waves" with the owner's settings (`web/src/components/Waves.tsx`). Its `opacity` is 0.12, so the lines are a dim grey-white; at 0.08 they vanish in places. It lies behind every page, the sidebar and both versions, and keeps running when the page changes. The top bar, the phone menu, pop-ups and notices cover other things, so they are solid and paint the same part of the lines themselves (`<Lines />`, a small WebGL view each), without a seam. The browser's own scrollbar is the one strip a page cannot paint.
- **The liquid page change** bends the lines too: page pictures have no background, and the liquid paints the newest frame behind them itself. Copying it from the background's canvas made Firefox too slow to follow a mouse wheel.
- **Light theme:** the component's own light mode, with dark lines. The sidebar stays dark with white lines.
- **Readable text:** the lines are dim enough to need no help. Text on the brightest line keeps a contrast of at least 4.5 to 1 on pages, and 4.2 to 1 in pop-ups. An earlier outline around letters was removed: on the owner's computer it turned a menu word into a white block. Form fields keep a plain background.
- **Less motion:** for people who ask their device for it, the lines stand still.
- **Headings:** Instrument Sans (SIL Open Font License), condensed and bold, on every device, chosen by the owner from a picture. This includes the name, menu groups, table and figure headings, chart titles and the questions in Help.

## One site, two versions
- **The address decides.** `/test` and everything below it is test money; every other address is real money (`web/src/lib/config.ts`). The build holds both deployments and picks one when a page loads. Without `/test`, a visitor is always on real money.
- **Switching loads the page again** (`web/src/components/Money.tsx`). No figure, quote or half-finished order can pass from one version to the other. The same page opens, except for a single market, test money and owner settings, which lead to Markets.
- **The wallet** is asked once to change network after a switch. Every transaction checks the network again first.
- **Data files:** prices, news, history, figures, mood and launches are shared. `risk` and the job's own `state` exist per version; the test ones are in `data/test/`. The job runs both in one go, with one safety key.

## Version 2: the real network
The contracts are the same as in Version 1. What differs is set by `shared/deployments/mainnet.json`, which `backend/src/deploy-real.ts` writes:

| | Version 1 | Version 2 |
|---|---|---|
| Tokens | Test copies | WETH, cbBTC and seven Stock Tokens |
| Prices for the limits | Test feeds | Chainlink. Older than 5 days counts as missing: deposits stop, withdrawals continue |
| Dollars | tUSD, swapped at the test desk | USDG, swapped by KyberSwap |
| Limits | $2,500 and $50,000 | $10 per wallet, $200 in total |
| Test money page | Yes | No |
| Country confirmation | No | Before depositing a Stock Token. Never for selling or withdrawing |
| Published-code check | Explorer | Sourcify, because the main network's explorer refuses automated requests |

**Netflix is left out.** It has no Chainlink feed on Robinhood Chain, so the contracts could not count it towards the limits. The owner can list it once there is one.

**Buying with USDG** (`web/src/lib/exchange.ts`). The browser asks KyberSwap's public service for a price and an instruction, without a key. `Zap` takes the USDG, runs the instruction at the one approved router, checks how much arrived, and trades at the Hub, all in one transaction. The instruction is not trusted: if too little arrives, everything is undone. A sale swaps exactly what the Hub pays at that moment. If others trade first and it would pay less, the sale is undone; if it would pay more, the difference is sent to the seller as the token.
- An exchange swap uses more gas than a direct trade: KyberSwap estimated 1 to 3 US cents. A direct trade is well under a cent.
- KyberSwap limits how often one visitor may ask (seen: 20 requests in 10 seconds, but only 4 a minute for the Firefox used in the tests). A trade therefore needs just two requests: the order reuses a price younger than 20 seconds. The price refreshes every 45 seconds. Someone who changes the amount several times within a minute in Firefox may see "busy" and has to wait. KyberSwap recommends sending a client name. Doing so did not raise the limit here and doubled the counted requests, so the site does not.
- KyberSwap can change or stop its public service, and excludes some countries. Trading with the token itself does not use it.

**Known limits of Version 2**
- WETH and cbBTC can have their code replaced by their operators in a way the code check does not see. For Stock Tokens the check follows the shared code behind them.
- The country confirmation is a statement by the user. The site does not check it.
