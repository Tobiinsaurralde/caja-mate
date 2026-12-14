import assert from 'node:assert/strict'
import { test } from 'node:test'

import { startOfDay, todaySummary } from '../src/features/widget/today'

const now = new Date(2026, 11, 14, 18, 30).getTime()
const sale = (over: Partial<Parameters<typeof todaySummary>[0][number]>) => ({
  ars: 1000,
  cluster: 'solana:devnet' as const,
  createdAt: now - 60_000,
  paidAt: now - 30_000,
  status: 'paid' as const,
  ...over,
})

test('widget total counts only paid sales from today on the selected network', () => {
  const sales = [
    sale({ ars: 2000 }),
    sale({ ars: 12000 }),
    sale({ ars: 5000, paidAt: undefined, status: 'pending' }),
    sale({ ars: 7000, cluster: 'solana:mainnet' as never }),
    sale({ ars: 9000, createdAt: startOfDay(now) - 1 }),
  ]
  assert.deepEqual(todaySummary(sales, 'solana:devnet', now), { paidCount: 2, pendingCount: 1, totalArs: 14000 })
  assert.deepEqual(todaySummary(sales, 'solana:mainnet', now), { paidCount: 1, pendingCount: 0, totalArs: 7000 })
})

test('widget day starts at local midnight', () => {
  assert.deepEqual(todaySummary([], 'solana:devnet', now), { paidCount: 0, pendingCount: 0, totalArs: 0 })
  const midnight = startOfDay(now)
  assert.equal(new Date(midnight).getHours(), 0)
  const sales = [sale({ createdAt: midnight }), sale({ createdAt: midnight - 1 })]
  assert.equal(todaySummary(sales, 'solana:devnet', now).paidCount, 1)
})
