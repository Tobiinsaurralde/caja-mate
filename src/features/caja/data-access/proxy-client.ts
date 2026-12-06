import { PROXY_URL } from '../config'

export interface PricePair {
  ars: number | null
  usd: number | null
}

export interface Prices {
  usdc: PricePair
  usdt: PricePair
  sol: PricePair
  /** Unix seconds of CoinGecko's last update. */
  updatedAt: number
}

export interface PoolSummary {
  address: string
  dex: string | null
  name: string
  reserveUsd: number
}

export interface TokenCheck {
  mint: string
  name: string
  symbol: string
  decimals: number | null
  imageUrl: string | null
  coingeckoCoinId: string | null
  priceUsd: number | null
  gtScore: number | null
  gtVerified: boolean | null
  mintAuthority: string | null
  freezeAuthority: string | null
  isHoneypot: boolean
  holdersCount: number | null
  top10HoldersPct: number | null
  pools: PoolSummary[]
  totalReserveUsd: number
}

export interface WalletBalances {
  tokens: {
    mint: string | null
    symbol: string | null
    name: string | null
    amount: number | null
    valueUsd: number | null
  }[]
  totalUsd: number
}

export interface ArsHistory {
  coin: string
  /** [unix ms, ARS price] */
  prices: [number, number][]
}

export class ProxyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${PROXY_URL}${path}`, init)
  } catch {
    throw new ProxyError(0, 'network error')
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok || !body) throw new ProxyError(res.status, body?.error ?? `HTTP ${res.status}`)
  return body
}

export const proxy = {
  balances: (address: string) => call<WalletBalances>(`/v1/wallet/${address}/balances`),
  devnetFaucet: (address: string) =>
    call<{ signature: string; lamports: string }>(`/v1/faucet/${address}`, { method: 'POST' }),
  history: (coin: string, fromS: number, toS: number) =>
    call<ArsHistory>(`/v1/history/${coin}?from=${Math.floor(fromS)}&to=${Math.ceil(toS)}`),
  prices: () => call<Prices>('/v1/prices'),
  token: (mint: string) => call<TokenCheck>(`/v1/token/${mint}`),
}
