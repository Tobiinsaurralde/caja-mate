import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toBaseUnits } from '../src/features/caja/util/amounts'
import { dollarSaved } from '../src/features/caja/util/dollar-saved'
import { EXAMPLE_DAYS, generateExampleSales } from '../src/features/caja/util/example-sales'

const DEVNET_USDC = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
const DAY_MS = 24 * 3600 * 1000
const NOW = Date.UTC(2026, 11, 15, 15, 30)
// usd-coin/ARS drifting from 1.500 to 1.628 over the window, hourly points.
const HISTORY: [number, number][] = Array.from({ length: EXAMPLE_DAYS * 24 + 1 }, (_, i) => {
  const t = NOW - EXAMPLE_DAYS * DAY_MS + i * 3600 * 1000
  return [t, 1500 + (128 * i) / (EXAMPLE_DAYS * 24)]
})

const sales = generateExampleSales({ cluster: 'solana:devnet', history: HISTORY, now: NOW, usdcMint: DEVNET_USDC })

test('example sales cover 30 days of paid USDC sales, none in the future', () => {
  assert.ok(sales.length >= EXAMPLE_DAYS)
  const days = new Set(sales.map((s) => new Date(s.paidAt!).toDateString()))
  assert.ok(days.size >= EXAMPLE_DAYS - 1)
  for (const s of sales) {
    assert.equal(s.status, 'paid')
    assert.equal(s.cluster, 'solana:devnet')
    assert.equal(s.mint, DEVNET_USDC)
    assert.equal(s.symbol, 'USDC')
    assert.ok(s.id.startsWith('example-'))
    assert.ok(s.paidAt! <= NOW && s.paidAt! > NOW - EXAMPLE_DAYS * DAY_MS)
    assert.ok(Number(s.amount) * s.arsPerToken >= s.ars - 0.01, 'never undercharged')
    toBaseUnits(s.amount, 6)
  }
})

test('example sales are the same on every run and empty without history', () => {
  const again = generateExampleSales({ cluster: 'solana:devnet', history: HISTORY, now: NOW, usdcMint: DEVNET_USDC })
  assert.deepEqual(again, sales)
  assert.deepEqual(generateExampleSales({ cluster: 'solana:devnet', history: [], now: NOW, usdcMint: DEVNET_USDC }), [])
})

test('Cierre values example sales above what was charged when the peso lost value', () => {
  const summary = dollarSaved(sales, 'solana:devnet', { usdc: 1628, usdt: 1628 }, NOW)
  assert.equal(summary.count, sales.length)
  assert.ok(summary.savedArs! > 0)
  assert.equal(dollarSaved(sales, 'solana:mainnet', { usdc: 1628, usdt: 1628 }, NOW).count, 0)
})
