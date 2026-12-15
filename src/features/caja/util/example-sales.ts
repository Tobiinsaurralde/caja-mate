import type { SolanaClusterId } from '@wallet-ui/react-native-kit'

import type { Sale } from '../data-access/caja-store'
import { arsToTokenAmount } from './amounts'

export const EXAMPLE_DAYS = 30
const DAY_MS = 24 * 3600 * 1000

/** Small seeded PRNG so every demo shows the same shop history. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function nearest(points: [number, number][], ms: number): number {
  let best = points[0]
  for (const p of points) if (Math.abs(p[0] - ms) < Math.abs(best[0] - ms)) best = p
  return best[1]
}

/**
 * 30 days of paid USDC sales for Cierre's example mode, each charged at CoinGecko's ARS price of
 * USDC at its time, so "lo que te cuidó el dólar" shows the peso's real drift. Never stored with real sales.
 */
export function generateExampleSales(p: {
  cluster: SolanaClusterId
  usdcMint: string
  /** CoinGecko usd-coin/ARS history, [unix ms, ARS]. */
  history: [number, number][]
  now: number
  seed?: number
}): Sale[] {
  if (!p.history.length) return []
  const rand = mulberry32(p.seed ?? 20261215)
  const sales: Sale[] = []
  for (let day = EXAMPLE_DAYS - 1; day >= 0; day--) {
    const midnight = new Date(p.now - day * DAY_MS)
    midnight.setHours(0, 0, 0, 0)
    const count = 1 + Math.floor(rand() * 4)
    for (let i = 0; i < count; i++) {
      const paidAt = midnight.getTime() + (9 + rand() * 11) * 3600 * 1000
      if (paidAt > p.now) continue
      const ars = (3 + Math.floor(rand() * 34)) * 500
      const arsPerToken = nearest(p.history, paidAt)
      const amount = arsToTokenAmount(ars, arsPerToken, 6)
      if (!amount) continue
      sales.push({
        amount,
        ars,
        arsPerToken,
        cluster: p.cluster,
        coingeckoId: 'usd-coin',
        createdAt: paidAt - 60_000,
        decimals: 6,
        id: `example-${day}-${i}`,
        mint: p.usdcMint,
        paidAt,
        recipient: '',
        reference: '',
        status: 'paid',
        symbol: 'USDC',
        url: '',
      })
    }
  }
  return sales.sort((a, b) => b.createdAt - a.createdAt)
}
