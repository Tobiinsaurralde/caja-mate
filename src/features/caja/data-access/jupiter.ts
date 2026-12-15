import {
  AccountRole,
  address,
  type Address,
  appendTransactionMessageInstructions,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase58Decoder,
  getBase64Encoder,
  type Instruction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  type TransactionSendingSigner,
  type TransactionSigner,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction } from '@solana-program/token'
import type { Account } from '@wallet-ui/react-native-kit'

import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { toBaseUnits } from '../util/amounts'
import type { TransferRequest } from '../util/solana-pay'
import { getMintInfo, MEMO_PROGRAM } from './pay-transfer-request'
import type { WalletBalances } from './proxy-client'

export const JUPITER_URL = 'https://lite-api.jup.ag/swap/v1'
export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
/** Jupiter's price may be at most this much worse than CoinGecko's before we refuse to pay. */
export const MAX_SPREAD = 0.03
export const SWAP_SLIPPAGE_BPS = 50
const MAX_PRIORITY_FEE_LAMPORTS = 100_000
const FEE_RESERVE_LAMPORTS = 5_000_000n

export type SwapErrorCode = 'no-route' | 'spread' | 'insufficient-token' | 'insufficient-sol' | 'jupiter'

export class SwapError extends Error {
  constructor(
    readonly code: SwapErrorCode,
    readonly value?: number,
  ) {
    super(code)
  }
}

export interface JupiterQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  swapMode: string
  slippageBps: number
  priceImpactPct: string
  routePlan: { swapInfo: { label?: string } }[]
  [key: string]: unknown
}

export interface JupiterInstruction {
  programId: string
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]
  data: string
}

export interface JupiterSwapInstructions {
  computeBudgetInstructions: JupiterInstruction[]
  setupInstructions: JupiterInstruction[]
  tokenLedgerInstruction: JupiterInstruction | null
  swapInstruction: JupiterInstruction
  cleanupInstruction: JupiterInstruction | null
  otherInstructions: JupiterInstruction[]
  addressLookupTableAddresses: string[]
}

export interface SwapCandidate {
  mint: string
  symbol: string
  amount: number
  valueUsd: number
  valueArs: number
}

/** Tokens the payer could swap into the requested token, most valuable first. Native SOL becomes wSOL. */
export function swapCandidates(balances: WalletBalances, excludeMint: string, arsPerUsd: number): SwapCandidate[] {
  return balances.tokens
    .filter((t) => t.mint !== excludeMint && (t.valueUsd ?? 0) > 0 && (t.amount ?? 0) > 0)
    .map((t) => ({
      amount: t.amount!,
      mint: t.mint ?? WSOL_MINT,
      symbol: t.symbol ?? (t.mint ? t.mint.slice(0, 4) : 'SOL'),
      valueArs: t.valueUsd! * arsPerUsd,
      valueUsd: t.valueUsd!,
    }))
    .sort((a, b) => b.valueUsd - a.valueUsd)
}

/** How much worse than CoinGecko the route is: 0.01 means the payer gives 1 % more value than they get. */
export function fairPriceSpread(p: {
  inAmount: bigint
  inDecimals: number
  inPriceUsd: number
  outAmount: bigint
  outDecimals: number
  outPriceUsd: number
}): number {
  const inUsd = (Number(p.inAmount) / 10 ** p.inDecimals) * p.inPriceUsd
  const outUsd = (Number(p.outAmount) / 10 ** p.outDecimals) * p.outPriceUsd
  if (!(outUsd > 0)) return Infinity
  return inUsd / outUsd - 1
}

export function toKitInstruction(ix: JupiterInstruction): Instruction {
  return {
    accounts: ix.accounts.map((a) => ({
      address: address(a.pubkey),
      role: a.isSigner
        ? a.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : a.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: getBase64Encoder().encode(ix.data),
    programAddress: address(ix.programId),
  }
}

async function jupiter<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${JUPITER_URL}${path}`, init)
  } catch {
    throw new SwapError('jupiter')
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string; errorCode?: string }) | null
  if (!res.ok || !body || body.error) {
    const noRoute = body?.errorCode === 'COULD_NOT_FIND_ANY_ROUTE' || /route/i.test(body?.error ?? '')
    throw new SwapError(noRoute ? 'no-route' : 'jupiter')
  }
  return body
}

export function quoteExactOut(p: { inputMint: string; outputMint: string; amount: bigint; slippageBps?: number }) {
  const q = new URLSearchParams({
    amount: p.amount.toString(),
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    restrictIntermediateTokens: 'true',
    slippageBps: String(p.slippageBps ?? SWAP_SLIPPAGE_BPS),
    swapMode: 'ExactOut',
  })
  return jupiter<JupiterQuote>(`/quote?${q}`)
}

export function getSwapInstructions(p: { quote: JupiterQuote; user: string; destinationTokenAccount: string }) {
  return jupiter<JupiterSwapInstructions>('/swap-instructions', {
    body: JSON.stringify({
      destinationTokenAccount: p.destinationTokenAccount,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: {
        priorityLevelWithMaxLamports: { maxLamports: MAX_PRIORITY_FEE_LAMPORTS, priorityLevel: 'medium' },
      },
      quoteResponse: p.quote,
      userPublicKey: p.user,
      wrapAndUnwrapSol: true,
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

export interface PreparedSwap {
  quote: JupiterQuote
  inDecimals: number
  outDecimals: number
  outTokenProgram: Address
  /** Most the payer can be charged (quote plus slippage), base units. */
  maxIn: bigint
  spread: number
}

/**
 * Quotes an ExactOut swap for the request and enforces the CoinGecko fair-price guard
 * and the payer's balances. Throws SwapError when the payment must not go ahead.
 */
export async function prepareSwap(p: {
  client: SolanaClient
  payer: Address
  inputMint: string
  inPriceUsd: number
  outPriceUsd: number
  request: TransferRequest
}): Promise<PreparedSwap> {
  const outputMint = p.request.splToken
  if (!outputMint || !p.request.amount) throw new SwapError('no-route')
  const [inMint, outMint] = await Promise.all([
    getMintInfo(p.client, address(p.inputMint)),
    getMintInfo(p.client, address(outputMint)),
  ])
  const amount = toBaseUnits(p.request.amount, outMint.decimals)
  const quote = await quoteExactOut({ amount, inputMint: p.inputMint, outputMint })
  if (BigInt(quote.outAmount) < amount) throw new SwapError('no-route')
  const maxIn = BigInt(quote.otherAmountThreshold)
  const spread = fairPriceSpread({
    inAmount: BigInt(quote.inAmount),
    inDecimals: inMint.decimals,
    inPriceUsd: p.inPriceUsd,
    outAmount: amount,
    outDecimals: outMint.decimals,
    outPriceUsd: p.outPriceUsd,
  })
  if (spread > MAX_SPREAD) throw new SwapError('spread', spread)

  const { value: lamports } = await p.client.rpc.getBalance(p.payer, { commitment: 'confirmed' }).send()
  if (p.inputMint === WSOL_MINT) {
    if (lamports < maxIn + FEE_RESERVE_LAMPORTS) throw new SwapError('insufficient-sol')
  } else {
    if (lamports < FEE_RESERVE_LAMPORTS) throw new SwapError('insufficient-sol')
    const { value } = await p.client.rpc
      .getTokenAccountsByOwner(
        p.payer,
        { mint: address(p.inputMint) },
        { commitment: 'confirmed', encoding: 'jsonParsed' },
      )
      .send()
    const held = value.reduce(
      (s, a) => s + BigInt((a.account.data.parsed.info as { tokenAmount: { amount: string } }).tokenAmount.amount),
      0n,
    )
    if (held < maxIn) throw new SwapError('insufficient-token')
  }
  return {
    inDecimals: inMint.decimals,
    maxIn,
    outDecimals: outMint.decimals,
    outTokenProgram: outMint.tokenProgram,
    quote,
    spread,
  }
}

/**
 * One transaction: Jupiter's route with the merchant's token account as destination, so the shop
 * receives exactly the requested amount, plus the Solana Pay reference keys for detection.
 */
export async function buildSwapPaymentMessage(p: {
  client: SolanaClient
  signer: TransactionSigner
  prepared: PreparedSwap
  request: TransferRequest
  blockhash: Parameters<typeof setTransactionMessageLifetimeUsingBlockhash>[0]
}) {
  const mint = address(p.request.splToken!)
  const recipient = address(p.request.recipient)
  const tokenProgram = p.prepared.outTokenProgram
  const [merchantAta] = await findAssociatedTokenPda({ mint, owner: recipient, tokenProgram })
  const ixs = await getSwapInstructions({
    destinationTokenAccount: merchantAta,
    quote: p.prepared.quote,
    user: p.signer.address,
  })
  // The ATA program ignores trailing accounts, so the reference keys ride on this instruction
  // instead of on Jupiter's route, whose remaining accounts are part of the route.
  const createAta = getCreateAssociatedTokenIdempotentInstruction({
    ata: merchantAta,
    mint,
    owner: recipient,
    payer: p.signer,
    tokenProgram,
  })
  const references = p.request.reference.map((r) => ({ address: address(r), role: AccountRole.READONLY }))
  const instructions: Instruction[] = [
    ...ixs.computeBudgetInstructions.map(toKitInstruction),
    { ...createAta, accounts: [...createAta.accounts, ...references] },
    ...ixs.setupInstructions.map(toKitInstruction),
    ...(ixs.tokenLedgerInstruction ? [toKitInstruction(ixs.tokenLedgerInstruction)] : []),
    ...(p.request.memo ? [getAddMemoInstruction({ memo: p.request.memo }, { programAddress: MEMO_PROGRAM })] : []),
    toKitInstruction(ixs.swapInstruction),
    ...(ixs.cleanupInstruction ? [toKitInstruction(ixs.cleanupInstruction)] : []),
    ...ixs.otherInstructions.map(toKitInstruction),
  ]
  const lookupTables = await fetchAddressesForLookupTables(
    ixs.addressLookupTableAddresses.map((a) => address(a)),
    p.client.rpc,
  )
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(p.signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(p.blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, lookupTables),
  )
}

/** Re-quotes right before signing so the wallet never signs a stale route. */
export async function paySwap(p: {
  account: Account
  client: SolanaClient
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
  inputMint: string
  inPriceUsd: number
  outPriceUsd: number
  request: TransferRequest
}): Promise<string> {
  const prepared = await prepareSwap({ ...p, payer: p.account.address })
  const { context, value: blockhash } = await p.client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const signer = p.getTransactionSigner(p.account.address, context.slot)
  const message = await buildSwapPaymentMessage({ blockhash, client: p.client, prepared, request: p.request, signer })
  const signature = await signAndSendTransactionMessageWithSigners(message)
  return getBase58Decoder().decode(signature)
}
