// Pricing for display and for working backwards from a wanted amount.
// Final quotes always come from the contract itself.
const n = (x: bigint) => Number(x) / 1e18

/** Price of each part as a share of one full set. They add up to 1. */
export function partShares(reserves: readonly bigint[], weights: readonly bigint[]): number[] {
  const raw = reserves.map((r, i) => n(weights[i]) / n(r))
  const sum = raw.reduce((a, b) => a + b, 0)
  return raw.map((x) => x / sum)
}

/** Parts of `k` received when `sets` full sets join the pool, before any fee. */
export function buyOut(r: number[], w: number[], k: number, sets: number): number {
  let l = 0
  for (let j = 0; j < r.length; j++) if (j !== k) l += w[j] * Math.log1p(sets / r[j])
  return sets - r[k] * Math.expm1(-l / w[k])
}

/** Full sets released when `parts` of `k` arrive, before any fee. */
export function sellOut(r: number[], w: number[], k: number, parts: number): number {
  let lo = 0
  let hi = Math.min(parts, ...r.filter((_, j) => j !== k))
  for (let i = 0; i < 200; i++) {
    const x = (lo + hi) / 2
    if (x === lo || x === hi) break
    let gain = 0
    for (let j = 0; j < r.length; j++) gain += w[j] * Math.log1p(((j === k ? parts : 0) - x) / r[j])
    if (gain >= 0) lo = x
    else hi = x
  }
  return lo
}

/** Backing needed, fee included, to receive `want` parts of `k`. Returns null if the pool cannot supply it. */
export function backingFor(
  reserves: readonly bigint[], weights: readonly bigint[], k: number, want: number, partsPerToken: number, feeBps: number,
): number | null {
  const r = reserves.map(n)
  const w = weights.map(n)
  let hi = want
  if (!(want > 0)) return null
  for (let i = 0; buyOut(r, w, k, hi) < want; i++) {
    hi *= 2
    if (i > 80 || !Number.isFinite(hi)) return null
  }
  let lo = 0
  for (let i = 0; i < 200; i++) {
    const x = (lo + hi) / 2
    if (x === lo || x === hi) break
    if (buyOut(r, w, k, x) < want) lo = x
    else hi = x
  }
  return hi / partsPerToken / (1 - feeBps / 10_000)
}

/** How much worse than the current price a trade is, fee included. 0.02 = 2%. */
export function costOfTrade(paid: number, received: number): number {
  return paid > 0 ? Math.max(0, 1 - received / paid) : 0
}
