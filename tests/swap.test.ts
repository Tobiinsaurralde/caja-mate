import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AccountRole } from '@solana/kit'

import { tokenBalanceDelta } from '../src/features/caja/data-access/find-payment'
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
