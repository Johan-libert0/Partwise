// The sums behind the Proof page: does the contract hold every token it owes, and do those tokens cover every part?
export type TokenProof = { id: number; held: bigint; owed: bigint }
export type MarketProof = { id: number; asset: number; /** Tokens behind this market. */ sets: bigint; /** Of each part. */ covers: bigint; exist: bigint }

const UNIT = 10n ** 18n
/** A part is in someone's wallet or still in the market. The most common part is the one that has to be covered. */
export function marketProof(m: { id: number; asset: number; partsPerToken: number; decimals: number }, sets: bigint, supplies: readonly bigint[], reserves: readonly bigint[]): MarketProof {
  const exist = supplies.reduce((top, s, i) => (s + reserves[i] > top ? s + reserves[i] : top), 0n)
  return { id: m.id, asset: m.asset, sets, covers: (sets * BigInt(m.partsPerToken) * UNIT) / 10n ** BigInt(m.decimals), exist }
}
export const tokenOk = (t: TokenProof) => t.held >= t.owed
export const marketOk = (m: MarketProof) => m.covers >= m.exist
/** Also checks that what stands behind the markets of a token is part of what is owed in that token. */
export const allBacked = (tokens: TokenProof[], markets: MarketProof[]) =>
  tokens.every(tokenOk) && markets.every(marketOk) && tokens.every((t) => markets.reduce((s, m) => s + (m.asset === t.id ? m.sets : 0n), 0n) <= t.owed)
/** Rounded down, so 99.99% never reads as 100%. */
export const covered = (have: bigint, need: bigint) => (need === 0n ? 1 : Number((have * 10_000n) / need) / 10_000)
