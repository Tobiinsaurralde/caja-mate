import type { Sale } from '../caja/data-access/caja-store'

export interface TodaySummary {
  pendingCount: number
  paidCount: number
  totalArs: number
}

export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Same day and network filter as the Cierre screen, so the widget and Cierre always agree. */
export function todaySummary(
  sales: Pick<Sale, 'ars' | 'cluster' | 'createdAt' | 'paidAt' | 'status'>[],
  clusterId: string,
  now: number,
): TodaySummary {
  const since = startOfDay(now)
  const today = sales.filter((s) => s.cluster === clusterId && s.createdAt >= since)
  const paid = today.filter((s) => s.status === 'paid' && !!s.paidAt)
  return {
    paidCount: paid.length,
    pendingCount: today.length - paid.length,
    totalArs: paid.reduce((sum, s) => sum + s.ars, 0),
  }
}
