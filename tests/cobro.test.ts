import { type Address, getCompiledTransactionMessageDecoder, type TransactionSendingSigner } from '@solana/kit'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { assetForMint, chargeAssetsFor, SKR } from '../src/features/caja/config'
import { findPayment } from '../src/features/caja/data-access/find-payment'
import { payTransferRequest } from '../src/features/caja/data-access/pay-transfer-request'
import { cobroText } from '../src/features/caja/i18n-cobro'
import { formatArs } from '../src/features/caja/util/amounts'
import {
  createReference,
  encodeTransferRequest,
  parseTransferRequest,
  plainText,
  saleMemo,
} from '../src/features/caja/util/solana-pay'

const MERCHANT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const PAYER = '7nBGAGsWZZ4qt8TRZypsv9jTm77vVKSRx6ZCEGMegtdu' as Address
const MEMO_V2 = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
const SYSTEM = '11111111111111111111111111111111'
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'

test('SKR is a mainnet-only charge asset and stays out of assetForMint (Cierre prices it via /v1/token)', () => {
  assert.deepEqual(chargeAssetsFor('solana:mainnet'), ['usdc', 'usdt', 'sol', 'skr'])
  assert.deepEqual(chargeAssetsFor('solana:devnet'), ['usdc', 'sol'])
  assert.equal(assetForMint('solana:mainnet', SKR.mint), null)
  assert.equal(SKR.decimals, 6)
})

test('sale memo is short plain text without Intl no-break spaces', () => {
  const ars = formatArs(2000, 'es-AR')
  const memo = saleMemo('4Ymk2aQ9xT1b', ars)
  assert.equal(memo, 'Caja Mate #4Ymk2aQ9xT1b - $ 2.000 ARS')
  assert.ok(!/[\u00A0\u202F]/.test(memo))
  assert.ok(new TextEncoder().encode(memo).length < 64)
  assert.equal(plainText('\u00A0a\u202Fb '), 'a b')
})

test('Solana Pay URL follows the spec: percent-encoded label, message and memo; round-trips', () => {
  const reference = createReference()
  const memo = saleMemo(reference.slice(0, 12), formatArs(12000, 'es-AR'))
  const url = encodeTransferRequest({
    amount: '7.37',
    label: 'Kiosco Don Tito & Hijos',
    memo,
    message: `${formatArs(12000, 'es-AR')} ARS`,
    recipient: MERCHANT,
    reference,
    splToken: SKR.mint,
  })
  assert.ok(url.startsWith(`solana:${MERCHANT}?amount=7.37&spl-token=${SKR.mint}&reference=${reference}&label=`))
  const query = url.slice(url.indexOf('?') + 1)
  // Every value is percent-encoded: no raw space, '#', '&' inside a value, '+' or non-ASCII byte.
  for (const part of query.split('&')) {
    const value = part.slice(part.indexOf('=') + 1)
    assert.match(value, /^[A-Za-z0-9\-_.!~*'()%]*$/, part)
  }
  assert.ok(query.includes('memo=Caja%20Mate%20%23'))
  const parsed = parseTransferRequest(url)
  assert.equal(parsed.label, 'Kiosco Don Tito & Hijos')
  assert.equal(parsed.message, '$ 12.000 ARS')
  assert.equal(parsed.memo, memo)
  assert.deepEqual(parsed.reference, [reference])
  assert.equal(parsed.splToken, SKR.mint)
})

test('Solana Pay amount must be a plain decimal with a leading zero', () => {
  const base = { recipient: MERCHANT, reference: createReference(), splToken: null }
  for (const bad of ['.5', '1.', '1e-3', '-1', '1,5']) {
    assert.throws(() => encodeTransferRequest({ ...base, amount: bad }), /invalid amount/, bad)
  }
  assert.doesNotThrow(() => encodeTransferRequest({ ...base, amount: '0.021185' }))
})

test('memo is optional when parsing third-party links', () => {
  assert.equal(parseTransferRequest(`solana:${MERCHANT}?amount=1`).memo, null)
})

function fakeClient(opts: { mintOwner?: string }) {
  const ok = <T>(value: T) => ({ send: async () => value })
  const rpc = {
    getAccountInfo: () => {
      const data = new Uint8Array(82)
      data[44] = 6
      return ok({ value: { data: [Buffer.from(data).toString('base64'), 'base64'], owner: opts.mintOwner } })
    },
    getBalance: () => ok({ value: 10_000_000_000n }),
    getLatestBlockhash: () => ok({ context: { slot: 1n }, value: { blockhash: SYSTEM, lastValidBlockHeight: 100n } }),
    getTokenAccountBalance: () => ok({ value: { amount: '1000000000' } }),
  }
  return { rpc } as never
}

async function capturePay(request: Parameters<typeof payTransferRequest>[0]['request'], mintOwner?: string) {
  let messageBytes: Uint8Array | null = null
  const signer: TransactionSendingSigner = {
    address: PAYER,
    signAndSendTransactions: async (txs) => {
      messageBytes = txs[0].messageBytes as unknown as Uint8Array
      return [new Uint8Array(64) as never]
    },
  }
  await payTransferRequest({
    account: { address: PAYER } as never,
    client: fakeClient({ mintOwner }),
    getTransactionSigner: () => signer,
    request,
  })
  const msg = getCompiledTransactionMessageDecoder().decode(messageBytes!)
  if (!('instructions' in msg)) throw new Error('expected a v0 message')
  const keys = msg.staticAccounts.map(String)
  return msg.instructions.map((ix) => ({
    accounts: (ix.accountIndices ?? []).map((i) => keys[i]),
    data: ix.data ? new TextDecoder().decode(ix.data as Uint8Array) : '',
    program: keys[ix.programAddressIndex],
  }))
}

test('SOL payment: memo (SPL Memo v2) sits immediately before the transfer, reference stays on the transfer', async () => {
  const reference = createReference()
  const memo = saleMemo(reference.slice(0, 12), '$ 2.000')
  const ixs = await capturePay({
    amount: '0.02',
    label: null,
    memo,
    message: null,
    recipient: MERCHANT,
    reference: [reference],
    splToken: null,
  })
  assert.deepEqual(
    ixs.map((i) => i.program),
    [MEMO_V2, SYSTEM],
  )
  assert.equal(ixs[0].data, memo)
  assert.deepEqual(ixs[0].accounts, [])
  assert.ok(ixs[1].accounts.includes(reference))
})

test('SPL payment (SKR): ATA create, memo, then transferChecked carrying the reference', async () => {
  const reference = createReference()
  const ixs = await capturePay(
    {
      amount: '880.5',
      label: null,
      memo: 'Caja Mate #x - $ 12.000 ARS',
      message: null,
      recipient: MERCHANT,
      reference: [reference],
      splToken: SKR.mint,
    },
    TOKEN,
  )
  assert.equal(ixs.length, 3)
  assert.equal(ixs[1].program, MEMO_V2)
  assert.equal(ixs[2].program, TOKEN)
  assert.ok(ixs[2].accounts.includes(reference))
})

test('no memo in the link: no memo instruction', async () => {
  const ixs = await capturePay({
    amount: '0.02',
    label: null,
    memo: null,
    message: null,
    recipient: MERCHANT,
    reference: [createReference()],
    splToken: null,
  })
  assert.deepEqual(
    ixs.map((i) => i.program),
    [SYSTEM],
  )
})

test('reference detection still matches a wallet transaction that carries a memo', async () => {
  const reference = createReference()
  // Shape of a jsonParsed transaction from Phantom/Solflare: compute budget, memo (parsed is a string), transfer.
  const tx = {
    blockTime: 1797286316n,
    meta: { err: null },
    transaction: {
      message: {
        instructions: [
          { programId: 'ComputeBudget111111111111111111111111111111', data: '3DTZbgwsozUF', accounts: [] },
          { program: 'spl-memo', programId: MEMO_V2, parsed: 'Caja Mate #abc - $ 2.000 ARS' },
          {
            parsed: { info: { destination: MERCHANT, lamports: 20_000_000, source: PAYER }, type: 'transfer' },
            program: 'system',
            programId: SYSTEM,
          },
        ],
      },
    },
  }
  const rpc = {
    getSignaturesForAddress: () => ({ send: async () => [{ err: null, signature: 'sig1' }] }),
    getTransaction: () => ({ send: async () => tx }),
  }
  const found = await findPayment({ rpc } as never, {
    amount: '0.02',
    decimals: 9,
    mint: null,
    recipient: MERCHANT,
    reference,
  })
  assert.deepEqual(found, { blockTime: 1797286316, signature: 'sig1', valid: true })
})

test('receipt text for the share sheet carries the sale, memo and explorer link', () => {
  const text = cobroText.es.receipt({
    amount: '1.228',
    ars: '$ 2.000',
    date: '14/12/2026, 19:30',
    memo: 'Caja Mate #abc - $ 2.000 ARS',
    merchant: 'Kiosco',
    symbol: 'USDC',
    txUrl: 'https://solscan.io/tx/sig1',
  })
  assert.match(text, /Kiosco · Comprobante de pago/)
  assert.match(text, /\$ 2\.000 = 1\.228 USDC/)
  assert.match(text, /Memo: Caja Mate #abc/)
  assert.match(text, /solscan\.io\/tx\/sig1/)
  assert.doesNotMatch(
    cobroText.en.receipt({
      ...{ amount: '1', ars: '$ 1', date: 'd', merchant: 'K', symbol: 'SOL' },
      memo: null,
      txUrl: null,
    }),
    /Memo|Transaction/,
  )
})
