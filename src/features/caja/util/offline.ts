export const FRESH_QUOTE_S = 120
export const MAX_CHARGE_QUOTE_AGE_S = 15 * 60

export type QuoteState = 'fresh' | 'stale' | 'expired'

/** How usable a CoinGecko quote is for pricing a new charge. */
export function quoteState(updatedAtS: number, nowMs: number): QuoteState {
  const age = quoteAgeS(updatedAtS, nowMs)
  if (age <= FRESH_QUOTE_S) return 'fresh'
  if (age <= MAX_CHARGE_QUOTE_AGE_S) return 'stale'
  return 'expired'
}

export function quoteAgeS(updatedAtS: number, nowMs: number): number {
  return Math.max(0, Math.round(nowMs / 1000 - updatedAtS))
}

/** Short age label shared by both languages: "12 s", "7 min", "3 h". */
export function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`
  return `${Math.floor(seconds / 3600)} h`
}

export type ErrorKind = 'offline' | 'rateLimited' | 'notFound' | 'unavailable' | 'declined' | 'unknown'

const NETWORK_MESSAGE = /network|failed to fetch|fetch failed|timed? ?out|timeout|socket|ECONN|ENOTFOUND/i
const DECLINED_MESSAGE = /declin|reject|cancel|denied|not authori[sz]ed/i

/** Maps proxy, RPC and wallet failures to what the user can do about them. */
export function errorKind(error: unknown): ErrorKind {
  if (!error) return 'unknown'
  const status = typeof error === 'object' && 'status' in error ? (error as { status: unknown }).status : undefined
  if (typeof status === 'number') {
    if (status === 0) return 'offline'
    if (status === 404) return 'notFound'
    if (status === 429) return 'rateLimited'
    if (status >= 500) return 'unavailable'
  }
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  if (DECLINED_MESSAGE.test(message)) return 'declined'
  if (NETWORK_MESSAGE.test(message)) return 'offline'
  return 'unknown'
}
