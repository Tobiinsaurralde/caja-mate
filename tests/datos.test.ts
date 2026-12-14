import { handle } from '../proxy/src/handler'
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import type { Sale } from '../src/features/caja/data-access/caja-store'
import { decide, identifiedIssuer, type TokenWithCategories } from '../src/features/caja/util/acceptance'
import { devaluation, dollarSaved } from '../src/features/caja/util/dollar-saved'

// Shapes and values as /v1/token returned them on 14 dic 2026, plus CoinGecko's /coins/{id} categories.
const USDC: TokenWithCategories = {
  categories: ['Stablecoins', 'USD Stablecoin', 'Solana Ecosystem', 'Fiat-backed Stablecoin'],
  coingeckoCoinId: 'usd-coin',
  decimals: 6,
  freezeAuthority: 'yes',
  gtScore: 79.2,
  gtVerified: true,
  holdersCount: 4_000_000,
  imageUrl: null,
  isHoneypot: false,
  mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  mintAuthority: 'yes',
  name: 'USD Coin',
  pools: [{ address: 'pool', dex: 'orca', name: 'USDC / SOL', reserveUsd: 5_937_104_598 }],
  priceUsd: 0.9997,
  symbol: 'USDC',
  top10HoldersPct: 38.17,
  totalReserveUsd: 5_937_104_598,
}

const TSLAX: TokenWithCategories = {
  categories: ['Tokenized Assets', 'Solana Ecosystem', 'Tokenized Stocks', 'BackedFi xStocks Ecosystem'],
  coingeckoCoinId: 'tesla-xstock',
  decimals: 8,
  freezeAuthority: 'yes',
  gtScore: 79.2,
  gtVerified: true,
  holdersCount: 20_000,
  imageUrl: null,
  isHoneypot: false,
  mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
  mintAuthority: 'yes',
  name: 'Tesla xStock',
  pools: [{ address: 'pool', dex: 'raydium', name: 'TSLAx / USDC', reserveUsd: 1_939_156 }],
  priceUsd: 362.35,
  symbol: 'TSLAx',
  top10HoldersPct: 66.7,
  totalReserveUsd: 1_939_156,
}

const FREEZE_NO_ISSUER: TokenWithCategories = {
  ...TSLAX,
  categories: null,
  coingeckoCoinId: null,
  gtVerified: false,
  mint: '6tnqQdQY8wV64NC6enkHt44jEuxRCAeKVeZWPMsrjSAD',
  mintAuthority: null,
  name: 'Some Token',
  symbol: 'SOME',
  top10HoldersPct: 20,
}

test('issuer rule: USDC is accepted, freeze authority only warns', () => {
  const d = decide(USDC, 7.4)
  assert.deepEqual(d.issuer, { kind: 'stablecoin', programme: null })
  assert.equal(d.accept, true)
  assert.equal(d.reasons.find((r) => r.code === 'freezeAuthority')?.kind, 'warn')
  assert.equal(d.discount, 0.005, 'no mint-authority surcharge for an identified issuer')
})

test('issuer rule: TSLAx is accepted as an xStocks tokenized stock', () => {
  const d = decide(TSLAX, 7.4)
  assert.deepEqual(d.issuer, { kind: 'tokenizedStock', programme: 'xStocks' })
  assert.equal(d.accept, true)
  assert.equal(d.reasons.find((r) => r.code === 'freezeAuthority')?.kind, 'warn')
  assert.ok(d.reasons.every((r) => r.kind !== 'block'))
})

test('issuer rule: freeze authority without a known issuer is still rejected', () => {
  const d = decide(FREEZE_NO_ISSUER, 7.4)
  assert.equal(d.issuer, null)
  assert.equal(d.accept, false)
  assert.equal(d.reasons[0].code, 'freezeAuthority')
  assert.equal(d.reasons[0].kind, 'block')
})

test('issuer rule: categories alone or verification alone are not enough', () => {
  assert.equal(identifiedIssuer({ ...USDC, gtVerified: false }), null)
  assert.equal(identifiedIssuer({ ...USDC, gtVerified: null }), null)
  assert.equal(identifiedIssuer({ ...USDC, categories: ['Meme', 'Solana Ecosystem'] }), null)
  assert.equal(identifiedIssuer({ ...USDC, coingeckoCoinId: null }), null)
  // A v0.1.0-era proxy response has no categories field at all.
  const { categories: _omit, ...legacy } = USDC
  assert.equal(identifiedIssuer(legacy), null)
  assert.equal(decide(legacy, 7.4).accept, false)
})

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const ENV = { COINGECKO_API_KEY: 'test', COINGECKO_API_BASE: 'https://cg.test' } as Parameters<typeof handle>[1]

function mockCoinGecko(coinId: string | null, categories: unknown, coinStatus = 200) {
  const calls: string[] = []
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input)
    calls.push(url)
    const body = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
    if (url.includes('/info'))
      return body({
        data: {
          attributes: {
            coingecko_coin_id: coinId,
            decimals: 6,
            freeze_authority: 'yes',
            gt_score: 79.2,
            gt_verified: true,
            image_url: null,
            mint_authority: 'no',
            name: 'X',
            symbol: 'X',
          },
        },
      })
    if (url.includes('/pools')) return body({ data: [] })
    if (url.includes('/token_price/')) return body({ data: { attributes: { token_prices: {} } } })
    if (url.includes('/coins/')) return body({ categories }, coinStatus)
    if (url.includes('/simple/price?ids=') && coinId) return body({ [coinId]: { usd: 0.9997 } })
    return body({}, 404)
  }) as typeof fetch
  return calls
}

const tokenReq = (mint: string) => new Request(`https://proxy.test/v1/token/${mint}`)

test('proxy /v1/token adds CoinGecko categories and keeps the v0.1.0 fields', async () => {
  const calls = mockCoinGecko('usd-coin', ['Stablecoins', 42, 'USD Stablecoin'])
  const res = await handle(tokenReq(USDC.mint), ENV)
  assert.equal(res.status, 200)
  const body = (await res.json()) as Record<string, unknown>
  assert.deepEqual(body.categories, ['Stablecoins', 'USD Stablecoin'])
  for (const key of [
    'coingeckoCoinId',
    'freezeAuthority',
    'gtScore',
    'gtVerified',
    'mintAuthority',
    'pools',
    'priceUsd',
  ])
    assert.ok(key in body, `missing ${key}`)
  assert.equal(body.freezeAuthority, 'yes')
  assert.equal(body.mintAuthority, null)
  assert.ok(calls.some((u) => u.startsWith('https://cg.test/coins/usd-coin?')))
  assert.equal(body.priceUsd, 0.9997, 'falls back to /simple/price when the on-chain price is missing')
})

test('proxy /v1/token: categories is null without a coin id or when /coins fails', async () => {
  let calls = mockCoinGecko(null, ['Stablecoins'])
  let body = (await (await handle(tokenReq(FREEZE_NO_ISSUER.mint), ENV)).json()) as Record<string, unknown>
  assert.equal(body.categories, null)
  assert.equal(body.priceUsd, null)
  assert.ok(!calls.some((u) => u.includes('/coins/') || u.includes('/simple/price?')))

  mockCoinGecko('usd-coin', null, 500)
  const res = await handle(tokenReq(USDC.mint), ENV)
  assert.equal(res.status, 200)
  body = (await res.json()) as Record<string, unknown>
  assert.equal(body.categories, null)

  calls = mockCoinGecko('../simple/price', ['Stablecoins'])
  body = (await (await handle(tokenReq(USDC.mint), ENV)).json()) as Record<string, unknown>
  assert.equal(body.categories, null)
  assert.ok(!calls.some((u) => u.includes('/coins/')))
})

const NOW = Date.UTC(2026, 11, 14, 22, 0)
const DAY = 24 * 3600 * 1000
const DEVNET_USDC = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
const MAINNET_USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'

function sale(p: Partial<Sale>): Sale {
  return {
    amount: '10',
    ars: 14000,
    arsPerToken: 1400,
    cluster: 'solana:devnet',
    coingeckoId: 'usd-coin',
    createdAt: NOW - DAY,
    decimals: 6,
    id: Math.random().toString(36).slice(2),
    mint: DEVNET_USDC,
    paidAt: NOW - DAY,
    recipient: 'r',
    reference: 'ref',
    status: 'paid',
    symbol: 'USDC',
    url: 'solana:x',
    ...p,
  }
}

test('dollarSaved: last-30-day paid USDC sales, pesos at charge vs USDC value now', () => {
  const sales = [
    sale({ amount: '10', ars: 14000, paidAt: NOW - 25 * DAY }),
    sale({ amount: '5', ars: 7250, paidAt: NOW - 2 * DAY }),
    sale({ amount: '99', ars: 99, paidAt: NOW - 31 * DAY }), // outside the window
    sale({ status: 'pending', paidAt: undefined }),
    sale({ amount: '0.1', ars: 20000, coingeckoId: 'solana', mint: null, symbol: 'SOL' }), // not a dollar
    sale({ cluster: 'solana:mainnet' }), // other cluster
  ]
  const out = dollarSaved(sales, 'solana:devnet', { usdc: 1500, usdt: 1490 }, NOW)
  assert.equal(out.count, 2)
  assert.equal(out.chargedArs, 21250)
  assert.equal(out.worthNowArs, 22500)
  assert.equal(out.savedArs, 1250)
})

test('dollarSaved: USDT uses its own price, and a missing price gives no total', () => {
  const sales = [sale({ cluster: 'solana:mainnet', mint: MAINNET_USDT, symbol: 'USDT' })]
  assert.equal(dollarSaved(sales, 'solana:mainnet', { usdc: 1500, usdt: 1490 }, NOW).worthNowArs, 14900)
  const noPrice = dollarSaved(sales, 'solana:mainnet', { usdc: 1500, usdt: null }, NOW)
  assert.equal(noPrice.count, 1)
  assert.equal(noPrice.worthNowArs, null)
  assert.equal(noPrice.savedArs, null)
  assert.equal(dollarSaved([], 'solana:devnet', { usdc: 1500, usdt: 1490 }, NOW).count, 0)
})

test('devaluation: share of value the peso lost against usd-coin over the window', () => {
  const points: [number, number][] = [
    [NOW - DAY, 1480],
    [NOW - 30 * DAY, 1400],
    [NOW - 15 * DAY, 1450],
  ]
  const d = devaluation(points, 1500)!
  assert.equal(d.from, 1400)
  assert.equal(d.to, 1500)
  assert.ok(Math.abs(d.pct - 1 / 15) < 1e-12)
  assert.equal(devaluation(points, null)!.to, 1480)
  assert.ok(devaluation([[NOW - 30 * DAY, 1600]], 1500)!.pct < 0)
  assert.equal(devaluation([], 1500), null)
  assert.equal(devaluation(undefined, 1500), null)
})

const historyReq = (coin: string, days: number) =>
  new Request(`https://proxy.test/v1/history/${coin}?from=${1_800_000_000 - days * 86400}&to=1800000000`)

test('proxy /v1/history: 31 days for usd-coin only, 3 days for the rest (incl. seeker)', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ prices: [[1, 1400]] }))) as typeof fetch
  assert.equal((await handle(historyReq('usd-coin', 31), ENV)).status, 200)
  const tooLong = await handle(historyReq('usd-coin', 32), ENV)
  assert.equal(tooLong.status, 400)
  assert.match(((await tooLong.json()) as { error: string }).error, /max 31 days/)
  assert.equal((await handle(historyReq('solana', 3), ENV)).status, 200)
  assert.equal((await handle(historyReq('solana', 4), ENV)).status, 400)
  assert.equal((await handle(historyReq('tether', 31), ENV)).status, 400)
  assert.equal((await handle(historyReq('seeker', 3), ENV)).status, 200)
  assert.equal((await handle(historyReq('seeker', 4), ENV)).status, 400)
  assert.equal((await handle(historyReq('bonk', 1), ENV)).status, 400)
})
