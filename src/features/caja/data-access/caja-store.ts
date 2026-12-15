import { useStore } from '@nanostores/react'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { atom } from 'nanostores'
import { createMMKV } from 'react-native-mmkv'

import type { Prices } from './proxy-client'

export type Lang = 'es' | 'en'

export interface Settings {
  lang: Lang
  marginPct: number
  merchantName: string
}

export interface Sale {
  id: string
  createdAt: number
  cluster: SolanaClusterId
  ars: number
  symbol: string
  coingeckoId: string | null
  mint: string | null
  decimals: number
  amount: string
  arsPerToken: number
  url: string
  reference: string
  recipient: string
  status: 'pending' | 'paid'
  signature?: string
  paidAt?: number
}

const storage = createMMKV({ id: 'caja-mate-data' })

function load<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getString(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const DEFAULT_SETTINGS: Settings = { lang: 'es', marginPct: 0, merchantName: '' }

export const $settings = atom<Settings>({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>('settings', {}) })
export const $sales = atom<Sale[]>(load<Sale[]>('sales', []))
/** Cierre's example mode. Memory only, never mixed into `$sales` or written to storage. */
export const $exampleSales = atom<Sale[] | null>(null)
/** Last CoinGecko quote that reached the phone, so the shop still sees a price offline. */
export const $lastPrices = atom<Prices | null>(load<Prices | null>('last-prices', null))

$settings.subscribe((v) => storage.set('settings', JSON.stringify(v)))
$sales.subscribe((v) => storage.set('sales', JSON.stringify(v.slice(0, 500))))
$lastPrices.subscribe((v) => {
  if (v) storage.set('last-prices', JSON.stringify(v))
})

export function updateSettings(patch: Partial<Settings>) {
  $settings.set({ ...$settings.get(), ...patch })
}

export function addSale(sale: Sale) {
  $sales.set([sale, ...$sales.get()])
}

export function markSalePaid(id: string, signature: string, paidAt: number) {
  $sales.set($sales.get().map((s) => (s.id === id ? { ...s, paidAt, signature, status: 'paid' as const } : s)))
}

export function removeSale(id: string) {
  $sales.set($sales.get().filter((s) => s.id !== id))
}

export const useSettings = () => useStore($settings)
export const useSales = () => useStore($sales)
