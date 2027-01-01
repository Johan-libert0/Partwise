# Setup guide

Needs Node.js 22.18 or newer. Foundry is needed only to change or test the contracts.

## Run the site on your computer
1. `npm ci`
2. `npm run job` collects prices and news into `web/public/data`. Set `HISTORY=all` the first time to fetch all price history (about 5 minutes).
3. `npm run dev`, then open the address it prints.

One site holds both versions: real money at the normal addresses and test money under `/test`. It needs `shared/deployments/mainnet.json` and `testnet.json`, which the deployments write. To build only one version, without the switch, set `VITE_NETWORK` to `mainnet` or `testnet`; for the data job, set `NETWORK` the same way.

## Deploy the contracts to the test network
1. Put a **new, temporary** private key in `.secrets/deployer.key`, and another in `.secrets/keeper.key`. Never use a personal wallet's key. Both files are ignored by git.
2. Send 0.002 test ETH to the deployer's address.
3. `npm run deploy:testnet` deploys everything and saves the addresses.
4. `npm run live` opens the first markets and performs every main action once. The transactions are listed in `docs/LIVE_TRANSACTIONS.md`.
5. `npm run handover -- 0xYourWallet` gives control to your wallet. This cannot be undone from the old key.

`deploy.ts` cannot deploy to the real network. Version 2 has its own script.

## Version 2: deploy to the real network (real money)
You need a wallet that will own the platform, and about $1 of ETH **on Robinhood Chain**.

1. Check everything and see the cost. This sends nothing: `npm run deploy:real -- 0xOwnerWallet`
2. Send the amount it shows to the deployer address it shows. The network must be Robinhood Chain, not Ethereum.
3. Deploy: `npm run deploy:real -- 0xOwnerWallet --send`

In one run the script deploys the contracts, lists the tokens, sets the limits ($10 per wallet, $200 in total), connects KyberSwap, reads everything back, gives control to the owner's wallet and returns the ETH it did not need.
- **Check the owner address twice.** Control cannot be taken back from a wrong address.
- It stops before spending more than 0.003 ETH on fees. Change this with `MAX_FEE_ETH`.
- If it is interrupted, run the same command again. It continues from where it stopped.
- The owner opens no markets and deposits nothing. The first user to open a market pays its starting money.

4. Build the site. It holds both versions, and visitors start on real money. The data job collects for both.
5. Before telling anyone, buy and sell about $1 with your own wallet.
6. Optional: publish the source code so that anyone can read it. In `contracts/`, for each contract: `forge verify-contract --chain 4663 --verifier sourcify <address> <name>`. This makes the contract code public.

## Put it online

**GitHub (code and data job).** Create a public repository and upload this folder. Then:
1. Settings → Secrets and variables → Actions → New repository secret: `KEEPER_KEY`, with the contents of `.secrets/keeper.key`.
2. Optional variable `SEC_CONTACT`: the address of your public help page. Not a personal email.
3. The data job creates the `data` branch on its first run. Each run then waits about 13 minutes and starts the next one, so the data is refreshed about every 15 minutes. GitHub's own timer stays on as a backup that restarts the chain if it breaks; if neither works, press Run workflow on the Actions page. Without `KEEPER_KEY` it collects everything but only reports risks and cannot start a safety hold. To pause it, add a repository variable `DATA_JOB` with the value `off`; a run that is already waiting may still collect once more. To start again, remove the variable and press Run workflow. The site can only read the `data` branch if the repository is public. A private one also has a monthly limit of free minutes. GitHub can delay runs at busy times, and pauses schedules in public repositories after 60 days without activity; the Actions page then shows a button to turn it on again.

**Render (website).** New → Blueprint, choose the repository, Apply. `render.yaml` holds all settings; in a copy of the repository, change `VITE_DATA_URL` there first. The free plan includes 5 GB a month.

**Railway (alternative).** New project → Deploy from GitHub repository. In the service settings:

| Setting | Value |
|---|---|
| Website type | Static site |
| Build command | `npm ci && npm run build` |
| Output directory | `web/dist` |
| Fallback file | `index.html` |
| Variable `VITE_NETWORK` | Leave out for both versions in one site (the same as `mainnet+testnet`). `mainnet` or `testnet` for one alone |
| Variable `VITE_DATA_URL` | `https://raw.githubusercontent.com/<owner>/<repository>/data` |

Railway's documentation says static sites are free, with no bandwidth limit.

## Change the name
`BRAND` in `web/src/lib/config.ts` and the title in `web/index.html`. The data job introduces itself to other services as `market-data-job`; set `CLIENT_NAME` to change that.

## Run the tests
| What | Command |
|---|---|
| Contracts | `cd contracts && forge test` |
| Site and job | `npm test` |
| Types | `npm run typecheck` |
| Browser | See below |

Browser tests use real contracts on a private chain:
```
anvil --accounts 6 --timestamp $(date -d '-5 days' +%s)
npm run deploy:local
npm run seed:local
cd web && VITE_NETWORK=local npx vite build && npm run test:e2e
```
The switch between real and test money needs a site with both. The same Version 1 tests also run on its test side:
```
cd web && VITE_NETWORK=mainnet+local npx vite build
VITE_NETWORK=mainnet+local npx playwright test --project switch
AT=/test VITE_NETWORK=mainnet+local npx playwright test --project pages
AT=/test VITE_NETWORK=mainnet+local npx playwright test --project actions
```
On the real side these only read the real network.

They use Microsoft Edge. Set `ENGINE` to `chrome`, `firefox`, `webkit` (Safari's engine), `iphone` or `android` for another. Run `npx playwright install firefox webkit` once first; `iphone` uses `webkit`, and `android` uses Edge.

Version 2 is tested with real tokens, prices and exchange on a private copy of the real network. Nothing reaches the real one:
```
anvil --fork-url https://rpc.mainnet.chain.robinhood.com --chain-id 4663 --auto-impersonate \
      --base-fee 20000000 --gas-price 20000000 --disable-min-priority-fee
npm run practice
cd web && VITE_NETWORK=practice VITE_RPC_URL=http://127.0.0.1:8545 npx vite build
VITE_NETWORK=practice npx playwright test --project real --workers 1
cd ../contracts && FORK=main forge test --match-contract Fork
```
Use a fresh copy for each run. The exchange quotes live prices, so once they have moved more than 1% from the copy's, orders are rightly refused. The public network also forgets older states after about 20 minutes.
