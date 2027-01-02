# Test results

Started 31 December 2026, last updated 1 January 2027. The newest results are under "Worth, proof, earnings weeks and the heading font". Older sections describe the site as it was then.

| Suite | Result | What it covers |
|---|---|---|
| Contracts | 46 of 46 passed | Random inputs 1,000 times each, 80 exact pricing answers, every hold reason, re-entry attacks, owner limits, random 30-step stories |
| Contracts on network copies | 2 of 2 passed (earlier run, contracts unchanged since) | Real NVDA and WETH on a copy of the main network; the five official test tokens on a copy of the test network |
| Site logic | 19 of 19 passed | Pricing against the same 80 answers, profit and loss (also over time), chart points and scales, contest scores, amounts |
| Data job | 9 of 9 passed | Feeds, SEC filings, company figures, risk filter |
| Every action in the browser | 15 of 15 passed in each of 5 setups (below) | Connect, claim, swap, buy, sell, switch, dollars, full sets, funding, fees, create market, held withdrawal, owner controls, contest, refusals, typing straight after a trade, switching before the balance has loaded |
| Every page in the browser | 59 checks in each setup (the cursor light does not apply to the phones). See the notes below | 14 addresses at 6 widths (320 to 2,200 pixels) without overflow or errors; automatic accessibility checks in light and dark; missing data; network down; menu folding, links and Back button; the front page, which holds only its centred heading, text and two buttons, and the logo; the dark grey page with see-through, open-sided sections; wrong network on a phone; the button light following the cursor; long history searches; charts: a new price, reading an earlier moment, keyboard, feed failure |
| Moving between pages by scrolling | 13 checks: Edge, Firefox and Safari's engine 13 of 13; simulated Pixel 12 and simulated iPhone 11 (the rest need a mouse wheel, or a page picture the iPhone simulation cannot check) | Down is next, up is previous, one page per gesture; address, menu and Back button in step; small movements spring back; both ends; quick sweeps, slow wheel notches and keys; the page under the liquid is the page that opens; no WebGL; reduced motion |
| Full rehearsal on a private copy of the test network | Passed | Deployment, 4 markets, 29 transactions, handover to the owner's wallet, data job, price correction, keeper limits |
| Public test network | Passed | Deployed for 0.00019 test ETH; 29 real transactions ([list](LIVE_TRANSACTIONS.md)); source of all 11 contracts published; control handed to the owner's wallet; site and data job checked against it |
| Charts on the public test network | Passed | SpaceX, NVIDIA and Alphabet prices equal to Chainlink's at that moment in all four ranges; profit over time equal to the contracts' figures for every wallet |
| Real wallet | Passed for the main actions | The owner's OKX extension on the public test network: connect, claim, buy $20 of a SpaceX part with test dollars, sell it for $19.80. No hold. All 5 transactions confirmed on the network |
| Clean install and build | Passed | `npm ci` and `npm run build`; 0 known vulnerabilities |

## Version 2, on a private copy of the real network
Real tokens, Chainlink prices, USDG and KyberSwap's live service. These tests sent nothing to the real network. Version 2 was deployed there afterwards ([record](MAINNET.md)): owner, limits, fee and tokens read back correctly, and all 9 pages opened against it without errors.

| Suite | Result | What it covers |
|---|---|---|
| Deployment | Passed | All checks and the cost against the real network, sending nothing. On the copy: 0.000156 ETH in fees ($0.26), limits and owner read back, unused ETH returned. Cut off after the third token and run again: it continued without deploying anything twice. Too little ETH, fees over the limit and a wrong owner are refused |
| Contracts | 2 of 2 passed | All nine tokens with their real price feeds under the $10 and $200 limits: open, buy, split, sell, join, withdraw, and refuse a deposit over the limit |
| Browser | 9 of 9 in each of the 5 setups below | No test wording; opening a market; USDG to a part and back, for ETH and Tesla; the country question; exchange down, exchange slow; an order tampered with on its way; the $10 limit; full sets; owner control |
| Data job | Passed | Mainnet settings, no problems. NVIDIA's news feeds are left out by themselves |

- In Firefox the last two tests ran separately on a fresh copy. The pauses for KyberSwap's limit made the first copy too old to read.
- Found and fixed: one missed answer from the exchange blocked the purchase until the amount was typed again; the page asked KyberSwap more often than it allows Firefox.
- A copy that is several minutes old can fail these tests, because the live price moves away from the frozen one. Checked once: 1.17% apart within about 10 minutes, with a 1% limit.
- Not tested: a real trade on the real network, a real wallet with Version 2, KyberSwap from other countries.

## Both versions in one site
The switch between real and test money was added last. These tests ran on the combined site.

| Suite | Result | What it covers |
|---|---|---|
| The switch | 14 checks, now 15, passed in each of the 5 setups | Real money first; both switches agree; the question, Cancel, Escape and Continue; the page is kept; links, reload and Back stay in the right version; the wallet is asked once, and what happens if it refuses; the top row at 14 widths from 320 pixels; folded menu; separate risk files; accessibility |
| Wallet actions on the test side | 15 of 15 in each setup | As in Version 1 |
| Pages on the test side | Passed in each setup, apart from the notes below | As in Version 1 |
| Trading on the real side | 9 of 9 in each of the 5 setups | On a private copy of the real network, as in Version 2 |
| Data job | Passed for both versions in one run | Company news feeds that forbid commercial use are not collected |

- One switch test ran out of its 60 seconds in the simulated iPhone, with 16 page loads. Split in two, it passed 8 of 8.
- Two page tests failed everywhere because they expected the old site: only the wallet button at the top, and the news file at its old address. After correcting the tests, both passed in every setup.
- Safari's engine once stayed on the grey loading boxes of a market page for 15 seconds, and twice did not react to the first scroll of the long scrolling test. All happened while other tests ran at the same time. Alone, the scrolling test passed 8 of 8, with and without the switch. The market page passed 5 of 5 on repeat. The cause was not found.
- Firefox often misses the 1.5 seconds to first paint, just as often without the switch (1.2 to 3.3 seconds on both).
- Found and fixed: the wallet button pushed the menu icon off a 320-pixel screen; the risk job could have carried "published" marks from the test tokens over to the real ones and started a wrong hold.

## Line background and new headings
Added on 1 January 2027, for both versions. All three suites ran in each of the 5 setups on the final code.

| Suite | Result | What it covers |
|---|---|---|
| Pages on the test side | Edge, Firefox and Safari's engine 72 checks, simulated Pixel 70, simulated iPhone 69. Passed, apart from the notes below | As before, plus headings in the heading font, and letter colours measured without their outline |
| Wallet actions on the test side | 15 of 15 in each setup | As before |
| The switch and the background | 19 checks in each setup. Passed, apart from the notes below | Lines behind every page and the sidebar on both sides, in the light theme, phone menu and pop-ups; no seam at the top bar; standing still for people who prefer less motion |
| Trading on the real side | Not repeated | Trading code unchanged since 9 of 9 in each setup |

- Failed once in the last round, then passed alone: the long scrolling test in Edge and in Safari's engine (6 of 6 each), two switch tests in Edge that waited for the public network (8 of 8), and a chart test in the simulated iPhone (5 of 5). Other programs were using more than half of the computer. The causes were not proven.
- Found and fixed: in Firefox, slow single notches of a mouse wheel never reached the next page, because the liquid copied the lines from another canvas; underlines hidden by the letters' outline; page pictures 15 pixels too wide on pages without a scrollbar; menu icons hard to see on bright lines.
- Afterwards the lines were dimmed to 12%, and the outline around letters and icons was removed: on the owner's computer it once turned a menu word into a white block, which could not be reproduced here. The background, accessibility and menu tests were repeated and passed in all 5 setups; the wallet tests were not.
- Speed while scrolling: 60 frames a second on this computer's graphics chip. Without one, about 19 in Safari's engine, 50 in Firefox and 56 in Edge.

## Worth, proof, earnings weeks and the heading font
Added on 1 January 2027, for both versions: "What is it worth?", expected against reported results, the Live proof page, earnings-week contests, and Instrument Sans for every heading.

| Suite | Result | What it covers |
|---|---|---|
| Site logic | 28 of 28 passed | As before, plus worth, reported results and earnings-week scoring |
| Data job | 12 of 12 passed | As before, plus reading the reported figures from SEC filings |
| Pages on the test side | Edge and Safari's engine 87 checks, simulated Pixel 85, simulated iPhone 84, all passed. Firefox 86 of 87: "opens quickly" failed | As before, plus the new pages and the heading font on 9 pages |
| Wallet actions on the test side | 17 of 17 in each of the 5 setups | As before, plus an earnings week from start to winner, and no answer for a market with little money in it |
| The switch and the background | 19 of 19 in Edge, Firefox, Safari's engine and the simulated iPhone. Simulated Pixel 18 of 19, see below | As before |
| Trading on the real side | 10 of 10 in each of the 5 setups, see the last note | On a private copy of the real network, as before, plus the proof page against the real tokens in the contract |

- The simulated Pixel failed "the lines move" once. Repeated, it passed 6 of 6. The cause was not found.
- In the first round all 5 setups stopped at claiming test dollars, because an interrupted earlier run had already claimed with the same practice wallet. On a fresh practice chain all passed.
- Safari's engine at first stopped at the third real-side test: the wallet's balances were not there within 15 seconds. The private copy needs about 7 seconds to fetch a new wallet's balances, against 0.6 on the real network. The test now loads them before it starts, and passed 10 of 10 twice in that engine. The other four setups passed before this change to the test.

## Online
1 January 2027, on Render. Ten real-money and 14 test-money addresses opened without errors, and the switch works. First paint in three openings: Edge 1.5 to 2.0 seconds, Safari's engine 0.8 to 1.3, Firefox 1.5 to 2.9, simulated Pixel alone 1.4 to 1.6. A first visit straight to the test markets took 5.7 to 7.4 seconds on the simulated Pixel, which draws the background without a graphics chip.

- Found and fixed: Safari's engine refused the fonts in the page pictures used while scrolling; browsers checked every file again on each visit.
- After these fixes the page tests in Safari's engine and the simulated iPhone, the scrolling tests in the other three setups, and the switch and background tests in Edge and Safari's engine were repeated. Two scrolling tests failed once each while several browsers ran at the same time: one in Safari's engine, one in Firefox. Alone they passed 10 of 10 and 4 of 4, the same as without the fixes.

## Larger front-page heading, and scrolling that was sometimes ignored
1 January 2027. All page tests ran on the final code: Edge, Firefox and Safari's engine 88 of 88, simulated Pixel 85, simulated iPhone 84 (the rest do not apply to phones). Switch and background: 19 of 19 in Edge and Safari's engine. Wallet tests were not repeated; nothing about trading changed.

- Found and fixed: when the next page's picture became ready in the middle of a scroll, the scrolling done until then was forgotten and the page sprang back. This explains most of the single failures of the long scrolling test noted above, where the cause was not found or other programs were blamed. A new test fails every time without the fix and passes with it in Edge, Firefox and Safari's engine.

**Browser setups:** Edge, Firefox, Safari's engine (WebKit), a simulated iPhone 15 and a simulated Pixel 7. The simulations copy the screen, touch and browser engine; they are not real phones. 

**Notes on the last full round**
- All wallet tests passed in all 5 setups. All page tests passed in all 5 setups after the fixes below, except "opens quickly".
- Edge failed two page tests at first. Both were fixed, and the 19 tests they could affect passed.
- Safari's engine sometimes crashed when a link was used during the short fade between pages (6 of 36 runs). The fade is now off in that engine, and 72 of 72 runs passed without it. After this change, Firefox, Safari's engine and the simulated iPhone ran all page tests; Edge and the simulated Pixel, which do not use the changed line, ran the 10 menu and link tests.
- "Opens quickly" allows 1.5 seconds to first paint. It does not pass every time on this computer. Last run, on the public test network, five openings each: Safari's engine and the simulated iPhone passed 5 of 5, the simulated Pixel 4 of 5, Edge 3 of 5. Firefox was stopped at the time limit after three readings: 1.2, 1.7 and 8.8 seconds. The version before this one has the same occasional slow openings. In 12 paired runs in Edge without the test's own file copying, the typical first paint was 0.49 seconds now and 0.46 before. The test used to copy every file while the page opened, which slowed it; it no longer does.
- On the public test network, one sweep at a time went through all 10 pages down and back up, on a desktop screen and with touch on a simulated Pixel, without errors.
- After the change to dark grey with thin partial lines, all wallet tests (15 in each setup) and all page tests were run again in all 5 setups. All passed except one timing test, on moving between pages without the liquid, in Safari's engine and Firefox. The fault was in the test: this computer stretched one quick scroll over seconds, and the site rightly took the last steps as new scrolling. The corrected test passed 54 of 54 runs in Safari's engine, Firefox, Edge and the simulated Pixel.
- After the front page was cut down, headings changed to Inter (Apple's own font on Apple devices) and boxes replaced by plain sections, all page and wallet tests were run once more in all 5 setups and passed. The "network does not answer" test now uses the Markets page, because the front page shows no live data.
- After Version 2 was added, all Version 1 tests were run again: wallet tests 15 of 15 in all 5 setups; page tests all passed in Firefox and both simulated phones. Edge failed two once (scrolling through every page, and the "network does not answer" message) and Safari's engine failed "opens quickly" once. Repeated, they passed 6 of 6, 6 of 6 and 5 of 5. The cause of the two single failures in Edge was not found.
- The finger input is real touch input on the simulated Pixel only. The simulated iPhone receives the events a finger causes.

**Speed**, production build on this computer, public test network, middle value of the last run. Measured before the front page was cut down. First paint, then markets shown: Edge 1.2 and 3.5 seconds, Safari's engine 0.4 and 2.8, Firefox 1.7 and 4.8 (three readings). The first visit downloads about 864 KB before compression. Readings vary a lot on this computer; recheck once the site is online.

**Problems found by these tests and fixed**
- A second trade straight after the first could be sent with an old quote. The contract refused it.
- A fast computer clock could have let a user withdraw early and trigger a hold.
- Countdowns could freeze on a quiet network.
- The amount box overflowed its panel; four accessibility faults.
- An amount typed just after a trade finished could be erased when balances refreshed.
- Safari's engine froze for about 3 seconds on the Markets page; layout now takes milliseconds.
- With "reduce motion" on, Safari's engine showed dark-mode text in black for a moment.
- The Amazon news feed allows only non-commercial use, so it was removed. NVIDIA's have the same rule and were removed as well, on 31 December 2026. See [feed terms](TECHNICAL.md).
- When anyone opened a market, every open page went blank for a moment and lost what was typed. Portfolio could have failed at the same moment.
- A switch typed before the balance had loaded used a rough estimate, and the contract refused it.
- A new price could take up to a minute to appear on the price chart.
- A security notice for the `ws` package, used by viem outside the browser, was published on 31 December. The fixed version is now required.
- The data job kept its position from an earlier deployment.

- New visitors could not load markets' history on the public test network: a search covering both contracts was over the network's limit. The site and the data job now ask about one contract at a time.
- On a phone with the wallet on the wrong network, the Switch network button pushed the menu button off the screen.
- Slow single notches of a mouse wheel did not add up to a page change, and the rest of a long sweep could carry into the new page.
- The first liquid movement paused for about 0.1 seconds. The pictures are now prepared beforehand.

**Not tested yet**
- Collecting a held withdrawal on the public test network: ticket 0 is due 48 hours after deployment, on 1 January 2027. It passed locally
- Other real wallets such as MetaMask, and the remaining actions in a real wallet (funding, full sets, creating a market): these passed with a stand-in wallet that follows the same standard
- Real phones (only simulated ones), and Safari on a real Mac or iPhone
- Reuse terms for the Google and SpaceX feeds: no rule specific to the feeds was found
- The GitHub and Railway setup
- An independent security audit

## Weekly report, the address on shared pictures, and a data job that restarts itself

1 January 2027, for both versions.

| Tests | Result | Notes |
|---|---|---|
| Site logic | 30 of 30 passed | Two new ones: the seven days, and how a change is told |
| Pages on the test side | Firefox 91 of 92. Before the correction below: Edge and Safari's engine 87 of 92, simulated Pixel 85 and iPhone 82 (3 and 4 do not apply) | New: the report's figures agree with each part's own page, and its picture can be saved |
| Scrolling tests after the correction | Edge 14 of 14, Safari's engine 13 of 14, simulated Pixel 12 and iPhone 11 (the rest do not apply) | |
| The switch and the background | Edge 19 of 19, Safari's engine 18 of 19 | |
| Every action in the browser | 17 of 17 in Edge | Not repeated in the other setups |
| Real tokens on a private copy | 10 of 10 twice in Edge, after one failed round | Not repeated in the other setups |
| Data job | Six runs in a row were started by the run before, no problems in any | GitHub's own timer had not started a run by then |

- Most failures in the first round came from the tests, which still expected Leaderboard to follow News. Weekly report now lies between them.
- Ran out of time while two browsers were busy, then passed 3 of 3 alone: two page tests in the simulated iPhone, Live proof in Firefox, and the switch test that opens 22 pages in Safari's engine. That last one now has two minutes.
- In the failed real-token round, a purchase with USDG waited more than 40 seconds at "Checking the transaction…", before anything was sent. It passed in both later rounds. The cause was not proven; the private copy fetches the exchange's data slowly.
- Safari's engine sometimes opens Live proof 56 pixels above its end when coming from below. That is one step of the test's wheel, which seems to reach the new page. It also happened before this change, and is not fixed.

## The X icon, and the background of long menus

1 January 2027. The icon at the bottom of the sidebar opens https://x.com/PartwiseApp in a new tab since 2 January (`X_URL` in `web/src/lib/config.ts`). When a long menu was scrolled, the background lines ended above its last icons; they now fill the sidebar at any length.

- Switch, menu and background: 19 of 19 in all five setups, including a new check of a scrolled menu.
- Pages and scrolling: Edge 92 of 92, Safari's engine 82 of 82, simulated iPhone 78 (4 do not apply). Firefox and the simulated Pixel did not repeat these. Wallet tests were not repeated; nothing about trading changed.
- After adding the link, 2 January: pages gave the same results. In the first round of the 19 switch and background tests, one failed in all five setups because it expected every sidebar link to stay on this site; it now checks only the site's own links. Five others ran out of time while the computer was busy: three in the simulated iPhone, one in the simulated Pixel and one in Safari's engine. All passed when repeated alone.
