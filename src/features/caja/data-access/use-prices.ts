import { useQuery } from '@tanstack/react-query'

import type { PayAsset } from '../config'
import { useSettings } from './caja-store'
import { proxy, type Prices } from './proxy-client'

export function usePrices() {
  return useQuery({ queryFn: proxy.prices, queryKey: ['cg-prices'], refetchInterval: 30_000 })
}

export function arsPerUsd(prices: Prices | undefined): number | null {
  const p = prices?.usdc
  return p?.ars && p.usd ? p.ars / p.usd : null
}

/** ARS per token from CoinGecko, plus the shop's optional margin. */
export function useArsRate(asset: PayAsset) {
  const prices = usePrices()
  const { marginPct } = useSettings()
  const base = prices.data?.[asset].ars ?? null
  return {
    isError: prices.isError,
    isLoading: prices.isLoading,
    marginPct,
    quote: prices.data,
    rate: base ? base * (1 + marginPct / 100) : null,
    refetch: prices.refetch,
  }
}
