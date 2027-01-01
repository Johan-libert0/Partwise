// Runs a list of wallet steps one after another and tells the user, in plain words, what is happening.
import { BaseError, ContractFunctionRevertedError, erc20Abi, type Abi, type Address, type Hash } from 'viem'
import { useSyncExternalStore } from 'react'
import { contestAbi, hubAbi, partTokenAbi, testDeskAbi, zapAbi } from '../../../shared/abi.ts'
import { CHAIN, networkTime, pub } from './config.ts'
import { queryClient } from './query.ts'
import { switchNetwork, walletClient } from './wallet.ts'

export type Call = { address: Address; abi: Abi | readonly unknown[]; functionName: string; args: readonly unknown[]; value?: bigint }
export type Step = { label: string; call: Call | (() => Promise<Call | null>) }
export type Job = {
  id: number
  title: string
  steps: string[]
  at: number
  phase: 'checking' | 'wallet' | 'waiting' | 'done' | 'failed'
  hash?: Hash
  message?: string
}

let jobs: Job[] = []
let next = 1
const subs = new Set<() => void>()
const put = (j: Job) => {
  jobs = jobs.some((x) => x.id === j.id) ? jobs.map((x) => (x.id === j.id ? j : x)) : [...jobs, j]
  subs.forEach((f) => f())
}
export const useJobs = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => jobs)
export const dismiss = (id: number) => {
  jobs = jobs.filter((j) => j.id !== id)
  subs.forEach((f) => f())
}

const WORDS: Record<string, string> = {
  PriceMoved: 'The price moved past your limit. Nothing was spent. Check the new quote and try again.',
  Expired: 'This took too long to confirm. Nothing was spent. Please try again.',
  DepositsClosed: 'Deposits for this token are closed for now. Withdrawals still work.',
  OverWalletCap: 'This would go over the deposit limit for one wallet.',
  OverTotalCap: 'This would go over the platform’s total deposit limit.',
  TooSmall: 'That amount is too small.',
  TradeTooLarge: 'That amount is too large for this market.',
  PriceUnavailable: 'The reference price is unavailable, so new deposits are paused. Withdrawals still work.',
  NotReady: 'This withdrawal is still on hold.',
  TooSoon: 'You can claim test dollars once every 24 hours.',
  EntryClosed: 'Entry for this contest has closed.',
  AlreadyEntered: 'You have already entered this contest.',
  NotAllowed: 'This wallet is not allowed to do that.',
  BadInput: 'One of the values is not accepted. Please check the form.',
  BadSwap: 'The dollar exchange could not fill this order. Nothing was spent.',
  InsufficientBalance: 'You do not have enough of this token.',
  InsufficientAllowance: 'The approval was too low. Please try again and approve the full amount.',
  TransferFromFailed: 'The token could not be moved. Check your balance and approval.',
  ScoreFell: 'The contract’s safety check stopped this trade. Nothing was spent.',
}
export function explain(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null
    const name = r?.data?.errorName
    if (name && WORDS[name]) return WORDS[name]
    const all = `${e.message} ${e.details ?? ''}`
    if (/user rejected|user denied|rejected the request/i.test(all) || (e.walk((x) => (x as any).code === 4001) as unknown)) return 'You cancelled this in your wallet. Nothing was sent.'
    if (/insufficient funds|exceeds the balance/i.test(all)) return 'You do not have enough ETH to pay the network fee.'
    if (/timed out|fetch failed|HTTP request failed/i.test(all)) return 'The network did not answer. Please try again.'
    return r ? 'The contract did not accept this. Nothing was spent.' : e.shortMessage
  }
  if ((e as any)?.code === 4001) return 'You cancelled this in your wallet. Nothing was sent.'
  return e instanceof Error ? e.message : 'Something went wrong.'
}

// Every known error, so a failure inside one contract called by another is still understood.
const ERRORS = [...hubAbi, ...partTokenAbi, ...zapAbi, ...testDeskAbi, ...contestAbi].filter((x) => x.type === 'error')
const EXTRA = [
  { type: 'error', name: 'TradeTooLarge', inputs: [] }, { type: 'error', name: 'ScoreFell', inputs: [] }, { type: 'error', name: 'TransferFromFailed', inputs: [] },
] as const

/** Returns true if every step succeeded. `onDone` runs with the success message, before balances refresh, so it never undoes what the user types next. */
export async function run(title: string, steps: Step[], success: string, onDone?: () => void): Promise<boolean> {
  const id = next++
  let job: Job = { id, title, steps: steps.map((s) => s.label), at: 0, phase: 'checking' }
  put(job)
  const set = (x: Partial<Job>) => put((job = { ...job, ...x }))
  try {
    if ((await walletClient().getChainId()) !== CHAIN.id) {
      set({ phase: 'wallet', message: `Switch your wallet to ${CHAIN.name}.` })
      await switchNetwork()
    }
    const wallet = walletClient()
    for (const [i, step] of steps.entries()) {
      set({ at: i, phase: 'checking', message: undefined, hash: undefined })
      const call = typeof step.call === 'function' ? await step.call() : step.call
      if (!call) continue
      const known = new Set((call.abi as any[]).filter((x) => x.type === 'error').map((x) => x.name))
      const abi = [...(call.abi as any[]), ...[...ERRORS, ...EXTRA].filter((x) => !known.has(x.name) && known.add(x.name))]
      // Try it first without sending, so a mistake never costs a fee.
      const { request } = await pub.simulateContract({ account: wallet.account, ...call, abi } as never)
      set({ phase: 'wallet' })
      const hash = await wallet.writeContract(request as never)
      set({ phase: 'waiting', hash })
      const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 })
      if (receipt.status !== 'success') throw new Error('The network rejected this transaction. Only the network fee was spent.')
    }
    onDone?.()
    set({ phase: 'done', at: steps.length, message: success })
    setTimeout(() => dismiss(id), 9_000)
    return true
  } catch (e) {
    set({ phase: 'failed', message: explain(e) })
    return false
  } finally {
    // Buttons stay busy until fresh balances and prices are in.
    await queryClient.invalidateQueries({ queryKey: ['chain'] }).catch(() => {})
  }
}

/** Adds an approval step only when it is needed, for exactly this amount. */
export const approveStep = (token: Address, symbol: string, spender: Address, amount: bigint): Step => ({
  label: `Allow ${symbol}`,
  call: async () => {
    const owner = walletClient().account.address
    const has = await pub.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, spender], blockTag: 'latest' })
    return has >= amount ? null : { address: token, abi: erc20Abi, functionName: 'approve', args: [spender, amount] }
  },
})
export const deadline = () => BigInt(networkTime() + 1200)
