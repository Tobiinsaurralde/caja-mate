import { normalizeBalances } from '../proxy/src/handler'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { TokenCheck } from '../src/features/caja/data-access/proxy-client'
import { errorKind, formatAge, quoteAgeS, quoteState } from '../src/features/caja/util/offline'
import { decide, priceImpact, roundUpDiscount } from '../src/features/caja/util/acceptance'
import { arsToTokenAmount, formatArs, fromBaseUnits, parseArs, toBaseUnits } from '../src/features/caja/util/amounts'
import {
  createReference,
  encodeTransferRequest,
  isAddress,
  parseTransferRequest,
} from '../src/features/caja/util/solana-pay'

const MERCHANT = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

test('parseArs reads Argentine formats', () => {
  assert.equal(parseArs('12.000'), 12000)
  assert.equal(parseArs('12000'), 12000)
  assert.equal(parseArs('1.234,50'), 1234.5)
  assert.equal(parseArs('1,5'), 1.5)
  assert.equal(parseArs('$ 2.000'), 2000)
  assert.equal(parseArs(''), null)
  assert.equal(parseArs('abc'), null)
  assert.equal(parseArs('0'), null)
})

test('arsToTokenAmount rounds up so the shop never gets less', () => {
  assert.equal(arsToTokenAmount(12000, 1620.5, 6), '7.405122')
  assert.equal(arsToTokenAmount(2000, 90755, 9), '0.022038')
  assert.equal(arsToTokenAmount(1620, 1620, 6), '1')
  assert.equal(arsToTokenAmount(0, 1620, 6), null)
})

test('base units round-trip', () => {
  assert.equal(toBaseUnits('7.405122', 6), 7405122n)
  assert.equal(toBaseUnits('1', 9), 1_000_000_000n)
  assert.equal(fromBaseUnits(22038000n, 9), '0.022038')
  assert.throws(() => toBaseUnits('0.0000001', 6))
})

test('formatArs keeps significant digits for tiny prices', () => {
  assert.match(formatArs(0.002836), /0,00284/)
  assert.match(formatArs(12000), /12\.000/)
})

test('Solana Pay transfer request encodes and parses', () => {
  const reference = createReference()
  assert.ok(isAddress(reference))
  const url = encodeTransferRequest({
    amount: '7.405122',
    label: 'Kiosco Mate',
    message: '$ 12.000',
    recipient: MERCHANT,
    reference,
    splToken: USDC,
  })
  assert.ok(url.startsWith(`solana:${MERCHANT}?amount=7.405122&spl-token=${USDC}&reference=${reference}`))
  const parsed = parseTransferRequest(url)
  assert.equal(parsed.recipient, MERCHANT)
  assert.equal(parsed.amount, '7.405122')
  assert.equal(parsed.splToken, USDC)
  assert.deepEqual(parsed.reference, [reference])
  assert.equal(parsed.label, 'Kiosco Mate')
  assert.equal(parsed.message, '$ 12.000')
})

test('parseTransferRequest rejects bad links', () => {
  assert.throws(() => parseTransferRequest('https://example.com'))
  assert.throws(() => parseTransferRequest('solana:notanaddress?amount=1'))
  assert.throws(() => parseTransferRequest(`solana:${MERCHANT}?amount=1e3`))
})

const base: TokenCheck = {
  coingeckoCoinId: 'bonk',
  decimals: 5,
  freezeAuthority: null,
  gtScore: 76,
  gtVerified: true,
  holdersCount: 900000,
  imageUrl: null,
  isHoneypot: false,
  mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  mintAuthority: null,
  name: 'Bonk',
  pools: [{ address: 'pool', dex: 'raydium', name: 'BONK / SOL', reserveUsd: 171782.71 }],
  priceUsd: 0.000002,
  symbol: 'Bonk',
  top10HoldersPct: 40.8,
  totalReserveUsd: 171782.71,
}

test('acceptance: liquid token accepted with a small discount and a concentration warning', () => {
  const d = decide(base, 7.4)
  assert.equal(d.accept, true)
  assert.equal(d.discount, 0.005)
  assert.ok(d.reasons.some((r) => r.code === 'concentratedWarn' && r.kind === 'warn'))
})

test('acceptance: freeze authority, thin pool, low score and heavy concentration are rejected', () => {
  assert.equal(decide({ ...base, freezeAuthority: 'X' }, 7.4).accept, false)
  assert.equal(decide({ ...base, pools: [{ ...base.pools[0], reserveUsd: 5000 }] }, 7.4).accept, false)
  assert.equal(decide({ ...base, gtScore: 12 }, 7.4).accept, false)
  assert.equal(decide({ ...base, top10HoldersPct: 82 }, 7.4).accept, false)
  assert.equal(decide({ ...base, pools: [] }, 7.4).accept, false)
})

test('acceptance: mint authority adds 2 % and a big sale into a small pool is rejected', () => {
  assert.equal(decide({ ...base, mintAuthority: 'M' }, 7.4).discount, 0.025)
  const big = decide({ ...base, pools: [{ ...base.pools[0], reserveUsd: 20000 }] }, 2000)
  assert.equal(big.accept, false)
  assert.ok(big.reasons.some((r) => r.code === 'discountTooHigh'))
})

test('price impact and discount rounding', () => {
  assert.ok(Math.abs(priceImpact(100, 200000) - 100 / 100100) < 1e-12)
  assert.equal(roundUpDiscount(0.0031), 0.005)
  assert.equal(roundUpDiscount(0.0051), 0.01)
  assert.equal(roundUpDiscount(0.01), 0.01)
})

test('normalizeBalances reads the CoinGecko wallet balances shape', () => {
  const out = normalizeBalances({
    data: {
      attributes: {
        balances: [
          {
            address: '11111111111111111111111111111111',
            balance: '2.5',
            name: 'Solana',
            network: 'solana',
            symbol: 'SOL',
            token_type: 'native',
            value_usd: '145.2',
          },
          {
            address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            balance: '300',
            name: 'USD Coin',
            network: 'solana',
            symbol: 'USDC',
            token_type: 'spl',
            value_usd: '300',
          },
        ],
        total_value_usd: '445.2',
      },
    },
  })
  assert.equal(out.totalUsd, 445.2)
  assert.deepEqual(
    out.tokens.map((t) => [t.symbol, t.mint, t.amount]),
    [
      ['USDC', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 300],
      ['SOL', null, 2.5],
    ],
  )
})

test('quoteState: fresh up to 2 min, stale up to 15 min, then expired', () => {
  const now = 1_800_000_000_000
  const at = (agoS: number) => now / 1000 - agoS
  assert.equal(quoteState(at(30), now), 'fresh')
  assert.equal(quoteState(at(121), now), 'stale')
  assert.equal(quoteState(at(15 * 60), now), 'stale')
  assert.equal(quoteState(at(15 * 60 + 1), now), 'expired')
  assert.equal(quoteState(at(-5), now), 'fresh')
  assert.equal(quoteAgeS(at(-5), now), 0)
})

test('formatAge picks seconds, minutes or hours', () => {
  assert.equal(formatAge(12), '12 s')
  assert.equal(formatAge(420), '7 min')
  assert.equal(formatAge(3 * 3600 + 5), '3 h')
})

test('errorKind maps proxy, RPC and wallet failures', () => {
  const withStatus = (status: number) => Object.assign(new Error('x'), { status })
  assert.equal(errorKind(withStatus(0)), 'offline')
  assert.equal(errorKind(withStatus(404)), 'notFound')
  assert.equal(errorKind(withStatus(429)), 'rateLimited')
  assert.equal(errorKind(withStatus(503)), 'unavailable')
  assert.equal(errorKind(withStatus(530)), 'unavailable')
  assert.equal(errorKind(new TypeError('Network request failed')), 'offline')
  assert.equal(errorKind(new Error('fetch failed')), 'offline')
  assert.equal(errorKind(new Error('User declined the request')), 'declined')
  assert.equal(errorKind(new Error('boom')), 'unknown')
  assert.equal(errorKind(null), 'unknown')
})
