import type { SolanaClusterId } from '@wallet-ui/react-native-kit'

import { assetForMint } from '../config'
import type { Sale } from '../data-access/caja-store'

export const DOLLAR_WINDOW_DAYS = 30
const DAY_MS = 24 * 3600 * 1000

export interface DollarSaved {
  count: number
  /** Pesos the shop charged for those sales. */
  chargedArs: number
  /** What the USDC/USDT received is worth in pesos today; null without a current price. */
  worthNowArs: number | null
  savedArs: number | null
}

/** Paid USDC/USDT sales of the last 30 days: pesos at charge vs their stablecoins valued at today's ARS price. */
export function dollarSaved(
  sales: Sale[],
  cluster: SolanaClusterId,
  arsNow: { usdc: number | null; usdt: number | null },
  now: number,
): DollarSaved {
  const since = now - DOLLAR_WINDOW_DAYS * DAY_MS
  const picked = sales.flatMap((s) => {
    if (s.cluster !== cluster || s.status !== 'paid' || !s.paidAt || s.paidAt < since) return []
    const asset = assetForMint(cluster, s.mint)
    return asset === 'usdc' || asset === 'usdt' ? [{ amount: Number(s.amount), ars: s.ars, asset }] : []
  })
  const chargedArs = picked.reduce((sum, s) => sum + s.ars, 0)
  const priced = picked.map((s) => (arsNow[s.asset] ? s.amount * arsNow[s.asset]! : null))
  const worthNowArs = priced.every((v) => v !== null) ? priced.reduce((sum, v) => sum + v!, 0) : null
  return {
    chargedArs,
    count: picked.length,
    savedArs: worthNowArs !== null ? worthNowArs - chargedArs : null,
    worthNowArs,
  }
}

export interface Devaluation {
  /** ARS per USDC at the start of the window and now. */
  from: number
  to: number
  /** Share of its dollar value the peso lost, e.g. 0.05 for 5 %; negative when it gained. */
  pct: number
}

/** Peso devaluation over CoinGecko's usd-coin/ARS history ([unix ms, ARS] points). */
export function devaluation(points: [number, number][] | undefined, arsNow: number | null): Devaluation | null {
  if (!points?.length) return null
  const first = points.reduce((a, b) => (b[0] < a[0] ? b : a))
  const last = points.reduce((a, b) => (b[0] > a[0] ? b : a))
  const from = first[1]
  const to = arsNow ?? last[1]
  if (!(from > 0) || !(to > 0)) return null
  return { from, pct: 1 - from / to, to }
}
