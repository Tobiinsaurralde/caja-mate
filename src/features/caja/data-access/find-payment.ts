import { address, type Signature } from '@solana/kit'
import { findAssociatedTokenPda } from '@solana-program/token'

import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { toBaseUnits } from '../util/amounts'

export interface PaymentQuery {
  reference: string
  recipient: string
  mint: string | null
  amount: string
  decimals: number
}

export interface FoundPayment {
  signature: string
  blockTime: number | null
  valid: boolean
}

interface ParsedIx {
  program?: string
  programId?: string
  parsed?: { type?: string; info?: Record<string, unknown> }
}

/** Looks up transactions that carry the sale's reference and checks recipient, mint and amount. */
export async function findPayment(client: SolanaClient, q: PaymentQuery): Promise<FoundPayment | null> {
  const sigs = await client.rpc
    .getSignaturesForAddress(address(q.reference), { commitment: 'confirmed', limit: 10 })
    .send()
  const expected = toBaseUnits(q.amount, q.decimals)
  let invalid: FoundPayment | null = null
  for (const s of sigs) {
    if (s.err) continue
    const tx = await getParsedTransaction(client, s.signature as Signature)
    if (!tx || tx.meta?.err) continue
    const ixs = tx.transaction.message.instructions as unknown as ParsedIx[]
    const blockTime = tx.blockTime === null ? null : Number(tx.blockTime)
    const ok =
      (await matches(ixs, q, expected)) ||
      (!!q.mint && tokenBalanceDelta(tx.meta as unknown as BalanceMeta, q.mint, q.recipient) >= expected)
    const found = { blockTime, signature: s.signature, valid: ok }
    if (ok) return found
    invalid ??= found
  }
  return invalid
}

/**
 * Mainnet and devnet already carry version 1 transactions, and asking for at most version 0 makes the
 * RPC reject those outright. Older validators reject the value 1 itself, hence the fallback.
 */
async function getParsedTransaction(client: SolanaClient, signature: Signature) {
  const get = (version: 0 | 1) =>
    client.rpc
      .getTransaction(signature, {
        commitment: 'confirmed',
        encoding: 'jsonParsed',
        maxSupportedTransactionVersion: version as 0,
      })
      .send()
  try {
    return await get(1)
  } catch {
    return get(0)
  }
}

interface TokenBalance {
  accountIndex: number
  mint: string
  owner?: string
  uiTokenAmount: { amount: string }
}

export interface BalanceMeta {
  preTokenBalances?: TokenBalance[] | null
  postTokenBalances?: TokenBalance[] | null
}

/**
 * Net change of `owner`'s `mint` balance in a transaction. Swap payments land through an inner
 * transfer, so the top-level instructions alone cannot show them.
 */
export function tokenBalanceDelta(meta: BalanceMeta | null | undefined, mint: string, owner: string): bigint {
  const sum = (list: TokenBalance[] | null | undefined) =>
    (list ?? [])
      .filter((b) => b.mint === mint && b.owner === owner)
      .reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n)
  return sum(meta?.postTokenBalances) - sum(meta?.preTokenBalances)
}

async function matches(ixs: ParsedIx[], q: PaymentQuery, expected: bigint): Promise<boolean> {
  for (const ix of ixs) {
    const info = ix.parsed?.info
    if (!info) continue
    if (!q.mint && ix.program === 'system' && ix.parsed?.type === 'transfer') {
      if (info.destination === q.recipient && BigInt(String(info.lamports)) >= expected) return true
    }
    if (
      q.mint &&
      (ix.program === 'spl-token' || ix.program === 'spl-token-2022') &&
      (ix.parsed?.type === 'transferChecked' || ix.parsed?.type === 'transfer')
    ) {
      // A plain `transfer` names no mint; landing in the merchant's ATA for q.mint proves it.
      if ((ix.parsed.type === 'transferChecked' && info.mint !== q.mint) || !ix.programId) continue
      const [ata] = await findAssociatedTokenPda({
        mint: address(q.mint),
        owner: address(q.recipient),
        tokenProgram: address(ix.programId),
      })
      const amount =
        ix.parsed.type === 'transfer' ? info.amount : (info.tokenAmount as { amount?: string } | undefined)?.amount
      if (info.destination === ata && amount && BigInt(String(amount)) >= expected) return true
    }
  }
  return false
}
