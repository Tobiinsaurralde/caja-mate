import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'

import type { PayAsset } from '../config'
import { $lastPrices, useSettings } from './caja-store'
import { proxy, type Prices } from './proxy-client'

export function usePrices() {
  const cached = useStore($lastPrices)
  const query = useQuery({
    queryFn: async () => {
      const prices = await proxy.prices()
      $lastPrices.set(prices)
      return prices
    },
    queryKey: ['cg-prices'],
    refetchInterval: 30_000,
    retry: 1,
  })
  return {
    data: query.data ?? cached ?? undefined,
    error: query.error,
    isError: query.isError,
    isFetching: query.isFetching,
    isLoading: query.isLoading && !cached,
    refetch: query.refetch,
  }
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
    error: prices.error,
    isError: prices.isError,
    isFetching: prices.isFetching,
    isLoading: prices.isLoading,
    marginPct,
    quote: prices.data,
    rate: base ? base * (1 + marginPct / 100) : null,
    refetch: prices.refetch,
  }
}
