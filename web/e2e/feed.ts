// Stands in for Chainlink on the real network, so a test decides when a new price is published.
import type { Page } from '@playwright/test'
import { decodeFunctionData, encodeFunctionResult, multicall3Abi, parseAbi, type Hex } from 'viem'

const abi = parseAbi(['function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)', 'function getRoundData(uint80 id) view returns (uint80, int256, uint256, uint256, uint80)'])
const PHASE = 1n << 64n

/** `rounds` holds [seconds, price], oldest first. Every feed answers with the same ones. Add to it to publish. */
export async function fakeFeed(page: Page, rounds: [number, number][]) {
  const answer = (data: Hex): Hex => {
    const { functionName, args } = decodeFunctionData({ abi: multicall3Abi, data })
    if (functionName !== 'aggregate3') throw new Error(functionName)
    return encodeFunctionResult({ abi: multicall3Abi, functionName, result: args[0].map((c) => {
      const call = decodeFunctionData({ abi, data: c.callData })
      const n = call.functionName === 'latestRoundData' ? rounds.length : Number(call.args[0] % PHASE)
      const r = rounds[n - 1]
      if (!r) return { success: false, returnData: '0x' as Hex }
      const id = PHASE + BigInt(n)
      return { success: true, returnData: encodeFunctionResult({ abi, functionName: 'getRoundData', result: [id, BigInt(Math.round(r[1] * 1e8)), BigInt(r[0]), BigInt(r[0]), id] }) }
    }) })
  }
  await page.route('https://rpc.mainnet.chain.robinhood.com/**', async (route) => {
    const body = route.request().postDataJSON()
    const one = (q: { id: number; method: string; params: [{ data: Hex }] }) => ({ jsonrpc: '2.0', id: q.id, result: q.method === 'eth_call' ? answer(q.params[0].data) : '0x1237' })
    await route.fulfill({ json: Array.isArray(body) ? body.map(one) : one(body), headers: { 'access-control-allow-origin': '*' } })
  })
}
