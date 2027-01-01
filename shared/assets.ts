// Every token the platform can use as backing, with its real-world reference sources.
export type AssetKey = 'ETH' | 'BTC' | 'TSLA' | 'SPCX' | 'NVDA' | 'GOOGL' | 'AMZN' | 'PLTR' | 'NFLX' | 'AMD'

export type AssetInfo = {
  key: AssetKey
  name: string
  kind: 'stock' | 'crypto'
  /** Where the V1 test token comes from. */
  origin: 'wrapped' | 'official' | 'ours'
  decimals: number
  /** Official Robinhood test token on the test network. */
  testToken?: `0x${string}`
  /** Real token on the main network. V1 uses it for reference data only. */
  mainToken: `0x${string}`
  /** Chainlink feed on the main network, 8 decimals. */
  feed?: `0x${string}`
  /** SEC company number. */
  cik?: number
}

export const STOCK_BEACON = '0x1df3ca0fd30ed5eeb09eb01938f4e9c5196e6ca5' as const

export const ASSETS: AssetInfo[] = [
  { key: 'ETH', name: 'Ethereum', kind: 'crypto', origin: 'wrapped', decimals: 18, mainToken: '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73', feed: '0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9' },
  { key: 'BTC', name: 'Bitcoin', kind: 'crypto', origin: 'ours', decimals: 8, mainToken: '0xcec185eb182c47d1ba1efc84e6959e18cd620be4', feed: '0xa2c5184bF03d373Dc9dE4876eb4Bce595B460251' },
  { key: 'TSLA', name: 'Tesla', kind: 'stock', origin: 'official', decimals: 18, testToken: '0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E', mainToken: '0x322F0929c4625eD5bAd873c95208D54E1c003b2d', feed: '0x4A1166a659A55625345e9515b32adECea5547C38', cik: 1318605 },
  { key: 'SPCX', name: 'SpaceX', kind: 'stock', origin: 'ours', decimals: 18, mainToken: '0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa', feed: '0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb', cik: 1181412 },
  { key: 'NVDA', name: 'NVIDIA', kind: 'stock', origin: 'ours', decimals: 18, mainToken: '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC', feed: '0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15', cik: 1045810 },
  { key: 'GOOGL', name: 'Alphabet', kind: 'stock', origin: 'ours', decimals: 18, mainToken: '0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3', feed: '0xF6f373a037c30F0e5010d854385cA89185AE638b', cik: 1652044 },
  { key: 'AMZN', name: 'Amazon', kind: 'stock', origin: 'official', decimals: 18, testToken: '0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02', mainToken: '0x12f190a9F9d7D37a250758b26824B97CE941bF54', feed: '0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C', cik: 1018724 },
  { key: 'PLTR', name: 'Palantir', kind: 'stock', origin: 'official', decimals: 18, testToken: '0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0', mainToken: '0x894E1EC2D74FFE5AEF8Dc8A9e84686acCB964F2A', feed: '0x820ABedFF239034956B7A9d2F0a331f9F075eB4c', cik: 1321655 },
  // Netflix has no on-chain feed yet, so its price comes from Robinhood's public price service.
  { key: 'NFLX', name: 'Netflix', kind: 'stock', origin: 'official', decimals: 18, testToken: '0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93', mainToken: '0xE0444EF8BF4eD74f74FD73686e2ddF4C1c5591E8', cik: 1065280 },
  { key: 'AMD', name: 'AMD', kind: 'stock', origin: 'official', decimals: 18, testToken: '0x71178BAc73cBeb415514eB542a8995b82669778d', mainToken: '0x86923f96303D656E4aa86D9d42D1e57ad2023fdC', feed: '0x943A29E7ae51A4798823ca9eEd2ed533B2A22C72', cik: 2488 },
]

/** The real network's dollars and the exchange that swaps them. */
export const REAL = {
  dollars: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168', // USDG, 6 decimals
  exchange: '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5', // KyberSwap's router
} as const
export const KYBER = 'https://aggregator-api.kyberswap.com/robinhood/api/v1'

export type Deployment = {
  network: 'local' | 'testnet' | 'mainnet'
  chainId: number
  startBlock: number
  owner: string
  hub: `0x${string}`
  zap: `0x${string}`
  contest: `0x${string}`
  weth: `0x${string}`
  /** The dollars people can pay with: test dollars or USDG. */
  dollars?: `0x${string}`
  /** Real exchange router. Main network only. */
  exchange?: `0x${string}`
  /** Test-network helpers. Absent on the main network. */
  desk?: `0x${string}`
  feeds?: `0x${string}`
  assets: { key: AssetKey; id: number; token: `0x${string}` }[]
}
