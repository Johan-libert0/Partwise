# Partwise

Split one stock or crypto token into tradable parts, on Robinhood Chain. "Partwise" is a working name.

Version 1 runs on **Robinhood Chain Testnet with test money only**. Version 2 is the same code for the **real Robinhood Chain**: the contracts were deployed on 31 December 2026 ([addresses](docs/MAINNET.md)); the website is not online yet. One website holds both, with a switch between real and test money. The contracts have not been audited.

| Folder | What it is |
|---|---|
| `contracts/` | The smart contracts and their tests (Foundry) |
| `web/` | The website (React, Vite) and its tests |
| `backend/` | The deployment scripts and the scheduled data job. There is no server and no database |
| `shared/` | Pricing, token list, contract interfaces and addresses used by both |
| `docs/` | [Setup](docs/SETUP.md) · [User guide](docs/USER_GUIDE.md) · [Technical reference](docs/TECHNICAL.md) · [Test results](docs/TEST_RESULTS.md) |

Quick start, once the contracts are deployed: `npm ci`, then `npm run dev`.

Independent project. Not affiliated with Robinhood or any company named in it. Third-party parts: Solady (MIT), IBM Plex Mono and Inter fonts (OFL), Hugeicons free icons (MIT), Activity Ribbon, Branched Menu, Liquid Drag, Line Waves and Specular Button by React Bits (MIT with Commons Clause: free to use inside this site, not to sell or share on its own; see `web/src/components/REACT_BITS_LICENSE.md`).
