import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AccountRole } from '@solana/kit'

import { findPayment, tokenBalanceDelta } from '../src/features/caja/data-access/find-payment'
import {
  fairPriceSpread,
  MAX_SPREAD,
  swapCandidates,
  toKitInstruction,
  WSOL_MINT,
} from '../src/features/caja/data-access/jupiter'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const MERCHANT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const PAYER = 'MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa'

test('swapCandidates drops the requested token and worthless dust, maps native SOL to wSOL, values in ARS', () => {
  const list = swapCandidates(
    {
      tokens: [
        { amount: 2, mint: USDC, name: 'USD Coin', symbol: 'USDC', valueUsd: 2 },
        { amount: 0.05, mint: null, name: 'Solana', symbol: 'SOL', valueUsd: 2.8 },
        { amount: 1_000_000, mint: BONK, name: 'Bonk', symbol: 'Bonk', valueUsd: 1.8 },
        { amount: 5, mint: 'Scam111111111111111111111111111111111111111', name: 'x', symbol: 'X', valueUsd: null },
      ],
      totalUsd: 6.6,
    },
    USDC,
    1628,
  )
  assert.deepEqual(
    list.map((c) => c.mint),
    [WSOL_MINT, BONK],
  )
  assert.equal(Math.round(list[1].valueArs), Math.round(1.8 * 1628))
})

test('fairPriceSpread compares the Jupiter route with CoinGecko prices', () => {
  // Real numbers from the mainnet simulation: 67,602,115,378 BONK base units (5 decimals) for 1.23 USDC.
  const spread = fairPriceSpread({
    inAmount: 67_602_115_378n,
    inDecimals: 5,
    inPriceUsd: 0.0000018230844947223294,
    outAmount: 1_230_000n,
    outDecimals: 6,
    outPriceUsd: 0.999707,
  })
  assert.ok(Math.abs(spread - 0.00228) < 0.0001, String(spread))
  assert.ok(spread <= MAX_SPREAD)
  const bad = fairPriceSpread({
    inAmount: 105n,
    inDecimals: 0,
    inPriceUsd: 1,
    outAmount: 100_000_000n,
    outDecimals: 6,
    outPriceUsd: 1,
  })
  assert.ok(bad > MAX_SPREAD)
  assert.equal(
    fairPriceSpread({ inAmount: 1n, inDecimals: 0, inPriceUsd: 1, outAmount: 0n, outDecimals: 6, outPriceUsd: 1 }),
    Infinity,
  )
})

test('toKitInstruction keeps account roles and decodes base64 data', () => {
  const ix = toKitInstruction({
    accounts: [
      { isSigner: true, isWritable: true, pubkey: PAYER },
      { isSigner: true, isWritable: false, pubkey: MERCHANT },
      { isSigner: false, isWritable: true, pubkey: USDC },
      { isSigner: false, isWritable: false, pubkey: BONK },
    ],
    data: 'AsBcFQA=',
    programId: 'ComputeBudget111111111111111111111111111111',
  })
  assert.deepEqual(
    ix.accounts!.map((a) => a.role),
    [AccountRole.WRITABLE_SIGNER, AccountRole.READONLY_SIGNER, AccountRole.WRITABLE, AccountRole.READONLY],
  )
  assert.deepEqual([...ix.data!], [2, 0xc0, 0x5c, 0x15, 0])
})

test('tokenBalanceDelta reads the merchant USDC change from transaction meta', () => {
  const meta = {
    postTokenBalances: [
      { accountIndex: 3, mint: USDC, owner: MERCHANT, uiTokenAmount: { amount: '1195728783' } },
      { accountIndex: 4, mint: BONK, owner: PAYER, uiTokenAmount: { amount: '100' } },
    ],
    preTokenBalances: [
      { accountIndex: 3, mint: USDC, owner: MERCHANT, uiTokenAmount: { amount: '1194498783' } },
      { accountIndex: 4, mint: BONK, owner: PAYER, uiTokenAmount: { amount: '67602115478' } },
    ],
  }
  assert.equal(tokenBalanceDelta(meta, USDC, MERCHANT), 1_230_000n)
  assert.equal(tokenBalanceDelta(meta, USDC, PAYER), 0n)
  // A merchant ATA created in the same transaction has no pre balance.
  assert.equal(
    tokenBalanceDelta(
      { postTokenBalances: [{ accountIndex: 1, mint: USDC, owner: MERCHANT, uiTokenAmount: { amount: '500' } }] },
      USDC,
      MERCHANT,
    ),
    500n,
  )
  assert.equal(tokenBalanceDelta(null, USDC, MERCHANT), 0n)
})

const MERCHANT_USDC_ATA = 'FGETo8T8wMcN2wCjav8VK6eh3dLk63evNDPxzLSJra8B'
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const REFERENCE = 'AsAeyaSgpXnkxq8ZYdwGAHTfSfe7MUpoZkiFX5b6uYtS'
const QUERY = { amount: '1.23', decimals: 6, mint: USDC, recipient: MERCHANT, reference: REFERENCE }

function fakeClient(tx: unknown, opts: { rejectVersion1?: boolean } = {}) {
  const versions: number[] = []
  const client = {
    rpc: {
      getSignaturesForAddress: () => ({ send: async () => [{ err: null, signature: 'sig1' }] }),
      getTransaction: (_sig: string, cfg: { maxSupportedTransactionVersion: number }) => ({
        send: async () => {
          versions.push(cfg.maxSupportedTransactionVersion)
          if (opts.rejectVersion1 && cfg.maxSupportedTransactionVersion === 1) throw new Error('Invalid params')
          return tx
        },
      }),
    },
  }
  return { client: client as never, versions }
}

function txWith(instructions: unknown[], meta: Record<string, unknown> = {}) {
  return { blockTime: 1797286000n, meta: { err: null, ...meta }, transaction: { message: { instructions } } }
}

function plainTransfer(destination: string, amount: string) {
  return {
    parsed: {
      info: { amount, authority: PAYER, destination, source: 'PayerUsdcAta1111111111111111111111111111111' },
      type: 'transfer',
    },
    program: 'spl-token',
    programId: TOKEN_PROGRAM,
  }
}

test('findPayment accepts a plain SPL transfer (no mint in the instruction) into the merchant ATA', async () => {
  const { client, versions } = fakeClient(txWith([plainTransfer(MERCHANT_USDC_ATA, '1230000')]))
  const found = await findPayment(client, QUERY)
  assert.deepEqual(found, { blockTime: 1797286000, signature: 'sig1', valid: true })
  assert.deepEqual(versions, [1])
})

test('findPayment rejects a plain transfer that underpays or goes to someone else', async () => {
  const under = await findPayment(fakeClient(txWith([plainTransfer(MERCHANT_USDC_ATA, '1229999')])).client, QUERY)
  assert.equal(under?.valid, false)
  const elsewhere = await findPayment(
    fakeClient(txWith([plainTransfer('Other11111111111111111111111111111111111111', '1230000')])).client,
    QUERY,
  )
  assert.equal(elsewhere?.valid, false)
})

test('findPayment accepts a swap whose USDC lands through an inner instruction, by merchant balance change', async () => {
  const swapIx = { programId: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' }
  const meta = {
    postTokenBalances: [{ accountIndex: 2, mint: USDC, owner: MERCHANT, uiTokenAmount: { amount: '1230000' } }],
    preTokenBalances: [],
  }
  const found = await findPayment(fakeClient(txWith([swapIx], meta)).client, QUERY)
  assert.equal(found?.valid, true)
})

test('findPayment falls back to version 0 when the RPC rejects maxSupportedTransactionVersion 1', async () => {
  const { client, versions } = fakeClient(txWith([plainTransfer(MERCHANT_USDC_ATA, '1230000')]), {
    rejectVersion1: true,
  })
  assert.equal((await findPayment(client, QUERY))?.valid, true)
  assert.deepEqual(versions, [1, 0])
})
