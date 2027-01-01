// Robinhood Chain's public server limits how many blocks one search may cover. Seen on 31 December 2026: 10,000,000 blocks when the
// request names one contract and at most one value for each topic, 100,000 otherwise. So ask about one contract, without a list of events.
/** Reads a stretch of blocks. If the network says it is too long, reads it in halves. */
export async function inPieces<T>(from: number, to: number, read: (from: number, to: number) => Promise<T[]>): Promise<T[]> {
  try {
    return await read(from, to)
  } catch (e) {
    const { message = '', details = '' } = e as { message?: string; details?: string }
    if (to - from < 1_000 || !/block range|query spans|blocks.*allowed|too many (blocks|results)|limit exceeded/i.test(`${message} ${details}`)) throw e
    const middle = Math.floor((from + to) / 2)
    return [...(await inPieces(from, middle, read)), ...(await inPieces(middle + 1, to, read))]
  }
}
