// One place for outside requests: time limits, a plain client name, one retry.
const AGENT = process.env.CLIENT_NAME ?? 'market-data-job/1.0'

export async function get(url: string, headers: Record<string, string> = {}): Promise<Response> {
  let last: unknown
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': AGENT, ...headers }, signal: AbortSignal.timeout(15_000) })
      if (r.ok) return r
      last = new Error(`${new URL(url).host} answered ${r.status}`)
      if (r.status < 500 && r.status !== 429) break
    } catch (e) {
      last = new Error(`${new URL(url).host}: ${(e as Error).message}`)
    }
    await sleep(2_000)
  }
  throw last
}
export const getJson = async (url: string, headers?: Record<string, string>) => (await get(url, headers)).json() as Promise<any>
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
