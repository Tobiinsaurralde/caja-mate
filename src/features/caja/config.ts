import type { SolanaClusterId } from '@wallet-ui/react-native-kit'

export const PROXY_URL = (process.env.EXPO_PUBLIC_PROXY_URL ?? 'http://10.0.2.2:8787').replace(/\/$/, '')

export type PayAsset = 'usdc' | 'usdt' | 'sol'

export interface AssetInfo {
  id: PayAsset
  symbol: string
  decimals: number
  coingeckoId: 'usd-coin' | 'tether' | 'solana'
}

export const ASSETS: Record<PayAsset, AssetInfo> = {
  usdc: { id: 'usdc', symbol: 'USDC', decimals: 6, coingeckoId: 'usd-coin' },
  usdt: { id: 'usdt', symbol: 'USDT', decimals: 6, coingeckoId: 'tether' },
  sol: { id: 'sol', symbol: 'SOL', decimals: 9, coingeckoId: 'solana' },
}

const MINTS: Partial<Record<SolanaClusterId, Partial<Record<PayAsset, string>>>> = {
  'solana:mainnet': {
    usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    usdt: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  },
  'solana:devnet': {
    usdc: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
  },
}

export function mintFor(cluster: SolanaClusterId, asset: PayAsset): string | null {
  if (asset === 'sol') return null
  return MINTS[cluster]?.[asset] ?? null
}

export function assetsFor(cluster: SolanaClusterId): PayAsset[] {
  return (['usdc', 'usdt', 'sol'] as PayAsset[]).filter((a) => a === 'sol' || mintFor(cluster, a) !== null)
}

export function assetForMint(cluster: SolanaClusterId, mint: string | null): PayAsset | null {
  if (!mint) return 'sol'
  const entries = Object.entries(MINTS[cluster] ?? {}) as [PayAsset, string][]
  return entries.find(([, m]) => m === mint)?.[0] ?? null
}

/**
 * Seeker's SKR, charged on mainnet only. Kept out of MINTS/assetForMint: it has no entry in the proxy's
 * /v1/prices, so it is priced through /v1/token (CoinGecko id `seeker`) and valued in Cierre like any other token.
 */
export const SKR = {
  coingeckoId: 'seeker',
  decimals: 6,
  id: 'skr',
  mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
  symbol: 'SKR',
} as const

export type ChargeAsset = PayAsset | 'skr'

export function chargeAssetsFor(cluster: SolanaClusterId): ChargeAsset[] {
  return cluster === 'solana:mainnet' ? [...assetsFor(cluster), 'skr'] : assetsFor(cluster)
}

/**
 * Test builds only: looks up .skr and Genesis Token for this mainnet address instead of the connected
 * wallet, so the Seeker badge can be checked without a Seeker. Never set in release builds.
 */
export const SEEKER_PREVIEW_ADDRESS = process.env.EXPO_PUBLIC_SEEKER_PREVIEW_ADDRESS || null

export const COINGECKO_ATTRIBUTION_URL = 'https://www.coingecko.com/en/api'
