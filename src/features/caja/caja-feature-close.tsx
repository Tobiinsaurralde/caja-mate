import { useStore } from '@nanostores/react'
import { keepPreviousData, useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { ActivityIndicator, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { assetForMint, mintFor } from './config'
import { $exampleSales, type Sale, useSales } from './data-access/caja-store'
import { proxy } from './data-access/proxy-client'
import { arsPerUsd, usePrices } from './data-access/use-prices'
import { useT } from './i18n'
import { datosText } from './i18n-datos'
import { exampleStrings } from './i18n-example'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { formatArs, formatUsd } from './util/amounts'
import { DOLLAR_WINDOW_DAYS, devaluation, dollarSaved } from './util/dollar-saved'
import { generateExampleSales } from './util/example-sales'
import { errorKind } from './util/offline'
import { useNow } from './util/use-now'

function startOfDay(ms: number) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function nearest(points: [number, number][] | undefined, ms: number): number | null {
  if (!points?.length) return null
  let best = points[0]
  for (const p of points) if (Math.abs(p[0] - ms) < Math.abs(best[0] - ms)) best = p
  return best[1]
}

const HOUR_S = 3600

/** Hour-aligned window so the proxy and CoinGecko caches are reused all hour. */
function dollarWindow(now: number) {
  const toS = Math.ceil(now / 1000 / HOUR_S) * HOUR_S
  return { fromS: toS - DOLLAR_WINDOW_DAYS * 24 * HOUR_S, toS }
}

export function CajaFeatureClose() {
  const { t, locale } = useT()
  const ex = exampleStrings(locale)
  const { cluster } = useAppCluster()
  const realSales = useSales()
  const example = useStore($exampleSales)
  const sales = example ?? realSales
  const usdcMint = mintFor(cluster.id, 'usdc')
  const prices = usePrices()
  const usdRate = arsPerUsd(prices.data)
  const now = useNow(60_000)
  const loadExample = useMutation({
    mutationFn: async () => {
      const { fromS, toS } = dollarWindow(Date.now())
      const { prices: history } = await proxy.history('usd-coin', fromS, toS)
      const generated = generateExampleSales({ cluster: cluster.id, history, now: Date.now(), usdcMint: usdcMint! })
      if (!generated.length) throw new Error('empty history')
      $exampleSales.set(generated)
    },
  })
  const since = startOfDay(now)
  const today = sales.filter((s) => s.cluster === cluster.id && s.createdAt >= since)
  const paid = today.filter((s): s is Sale & { paidAt: number } => s.status === 'paid' && !!s.paidAt)
  const pending = today.length - paid.length

  const fromS = paid.length ? Math.floor(Math.min(...paid.map((s) => s.paidAt)) / 1000) - 3600 : 0
  const toS = Math.floor(now / 60_000) * 60
  const coins = [...new Set(paid.map((s) => s.coingeckoId).filter((c): c is string => !!c))]
  const history = useQueries({
    queries: coins.map((coin) => ({
      queryFn: () => proxy.history(coin, fromS, toS),
      placeholderData: keepPreviousData,
      queryKey: ['ars-history', coin, fromS, toS],
      staleTime: 300_000,
    })),
  })
  const historyFailed = history.some((h) => h.isError) || prices.isError
  const historyByCoin = new Map(coins.map((c, i) => [c, history[i]?.data?.prices]))

  const otherMints = [...new Set(paid.filter((s) => s.mint && !assetForMint(cluster.id, s.mint)).map((s) => s.mint!))]
  const otherPrices = useQueries({
    queries: otherMints.map((mint) => ({ queryFn: () => proxy.token(mint), queryKey: ['cg-token', mint] })),
  })
  const usdByMint = new Map(otherMints.map((m, i) => [m, otherPrices[i]?.data?.priceUsd ?? null]))

  function arsNowPerToken(sale: Sale): number | null {
    const asset = assetForMint(cluster.id, sale.mint)
    if (asset) return prices.data?.[asset].ars ?? null
    const usd = sale.mint ? usdByMint.get(sale.mint) : null
    return usd && usdRate ? usd * usdRate : null
  }

  const rows = paid.map((sale) => {
    const amount = Number(sale.amount)
    const atPayPrice = sale.coingeckoId ? nearest(historyByCoin.get(sale.coingeckoId), sale.paidAt) : null
    const nowPrice = arsNowPerToken(sale)
    return {
      atPayment: atPayPrice ? amount * atPayPrice : null,
      now: nowPrice ? amount * nowPrice : null,
      sale,
    }
  })
  const charged = paid.reduce((sum, s) => sum + s.ars, 0)
  const worthNow = rows.every((r) => r.now !== null) ? rows.reduce((sum, r) => sum + r.now!, 0) : null
  const diff = worthNow !== null ? Math.round(worthNow - charged) : null

  return (
    <ShellUiPage>
      {example ? (
        <Card className="gap-2 border border-amber-400 bg-amber-50 p-4 dark:bg-amber-950">
          <Text className="text-lg font-bold text-amber-800 dark:text-amber-300">{ex.exampleBanner}</Text>
          <Text className="text-amber-800 dark:text-amber-200">{ex.exampleBannerHelp}</Text>
          <Button onPress={() => $exampleSales.set(null)} size="sm" variant="outline">
            {ex.clearExample}
          </Button>
        </Card>
      ) : null}
      <Card className="gap-3 p-5">
        <Card.Title className="text-xl font-bold">
          {t.closeTitle} · {t.today}
        </Card.Title>
        <Text className="text-neutral-500">
          {t.salesCount(paid.length)}
          {pending ? ` · ${t.pendingSales(pending)}` : ''}
        </Text>
        {paid.length === 0 ? (
          <View className="gap-3">
            <Text className="text-neutral-600 dark:text-neutral-300">{t.noSales}</Text>
          </View>
        ) : (
          <View className="gap-3">
            <View className="flex-row gap-3">
              <Stat label={t.atSale} value={formatArs(charged, locale)} />
              <Stat label={t.now} value={worthNow !== null ? formatArs(worthNow, locale) : '—'} />
            </View>
            {diff !== null ? (
              <Text
                className={`text-lg font-semibold ${diff > 0 ? 'text-green-600' : diff < 0 ? 'text-red-600' : 'text-neutral-600 dark:text-neutral-300'}`}
              >
                {t.diff}: {diff > 0 ? '+' : diff < 0 ? '−' : ''}
                {formatArs(Math.abs(diff), locale)}
              </Text>
            ) : null}
          </View>
        )}
        {!example && usdcMint ? (
          <Button
            isDisabled={loadExample.isPending}
            onPress={() => loadExample.mutate()}
            variant={paid.length === 0 ? 'secondary' : 'ghost'}
          >
            {ex.showExample}
          </Button>
        ) : null}
        {loadExample.isError ? <Text className="text-red-600">{ex.exampleError}</Text> : null}
      </Card>

      {rows.length ? (
        <Card className="gap-3 p-5">
          {rows.map(({ sale, atPayment, now: worth }) => (
            <View className="gap-0.5 border-b border-neutral-200 pb-3 dark:border-neutral-800" key={sale.id}>
              <View className="flex-row justify-between">
                <Text className="font-semibold text-neutral-900 dark:text-white">
                  {sale.amount} {sale.symbol}
                </Text>
                <Text className="text-neutral-500">
                  {new Date(sale.paidAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
              <Text className="text-neutral-700 dark:text-neutral-200">
                {formatArs(sale.ars, locale)} {t.rowCharged}
              </Text>
              <Text className="text-sm text-neutral-500">
                {atPayment !== null ? formatArs(atPayment, locale) : '—'} {t.rowAtPayment} ·{' '}
                {worth !== null ? formatArs(worth, locale) : '—'} {t.rowNow}
              </Text>
            </View>
          ))}
          <Text className="text-xs text-neutral-500">{t.closeNote}</Text>
          {historyFailed ? (
            <Text className="text-xs text-amber-700 dark:text-amber-400">{t.historyUnavailable}</Text>
          ) : null}
        </Card>
      ) : null}

      <DollarSavedCard now={now} sales={sales} />
      <WalletBalanceCard />
      <CajaUiAttribution />
    </ShellUiPage>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 gap-1 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-900">
      <Text className="text-neutral-500">{label}</Text>
      <Text className="text-2xl font-bold text-neutral-900 dark:text-white">{value}</Text>
    </View>
  )
}

function DollarSavedCard({ now, sales }: { now: number; sales: Sale[] }) {
  const { t, locale, lang } = useT()
  const td = datosText[lang]
  const { cluster } = useAppCluster()
  const prices = usePrices()
  const { fromS, toS } = dollarWindow(now)
  const history = useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => proxy.history('usd-coin', fromS, toS),
    queryKey: ['ars-history', 'usd-coin', fromS, toS],
    staleTime: 3_600_000,
  })
  const summary = dollarSaved(
    sales,
    cluster.id,
    { usdc: prices.data?.usdc.ars ?? null, usdt: prices.data?.usdt.ars ?? null },
    now,
  )
  const deval = devaluation(history.data?.prices, prices.data?.usdc.ars ?? null)

  return (
    <Card className="gap-3 p-5">
      <View className="gap-0.5">
        <Card.Title className="text-lg font-bold">{td.dollarTitle}</Card.Title>
        <Text className="text-neutral-500">
          {td.dollarPeriod}
          {summary.count ? ` · ${td.dollarSales(summary.count)}` : ''}
        </Text>
      </View>
      {summary.count === 0 ? (
        <Text className="text-neutral-600 dark:text-neutral-300">{td.dollarNoSales}</Text>
      ) : (
        <View className="gap-3">
          <View className="flex-row gap-3">
            <Stat label={td.dollarCharged} value={formatArs(summary.chargedArs, locale)} />
            <Stat
              label={td.dollarNow}
              value={summary.worthNowArs !== null ? formatArs(summary.worthNowArs, locale) : '—'}
            />
          </View>
          {summary.savedArs !== null ? (
            <Text className={`text-lg font-semibold ${summary.savedArs >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {td.dollarSaved(summary.savedArs, locale)}
            </Text>
          ) : null}
        </View>
      )}
      {history.isLoading ? (
        <ActivityIndicator />
      ) : deval ? (
        <Text className="text-neutral-700 dark:text-neutral-200">
          {td.devaluation(deval.pct, deval.from, deval.to, locale)}
        </Text>
      ) : (
        <Text className="text-xs text-amber-700 dark:text-amber-400">
          {td.devaluationUnavailable}
          {history.isError ? ` ${t.errors[errorKind(history.error)]}` : ''}
        </Text>
      )}
      <Text className="text-xs text-neutral-500">{td.dollarNote}</Text>
    </Card>
  )
}

function WalletBalanceCard() {
  const { t, locale } = useT()
  const { account } = useMobileWallet()
  const balances = useQuery({
    enabled: !!account,
    queryFn: () => proxy.balances(account!.address),
    queryKey: ['cg-balances', account?.address],
    retry: 1,
  })

  return (
    <Card className="gap-2 p-5">
      <Card.Title className="text-lg font-bold">{t.walletBalance}</Card.Title>
      {!account ? (
        <Text className="text-neutral-500">{t.connectToSee}</Text>
      ) : balances.isLoading ? (
        <ActivityIndicator />
      ) : balances.isError ? (
        <Text className="text-neutral-500">
          {t.balanceUnavailable}: {t.errors[errorKind(balances.error)]}
        </Text>
      ) : balances.data ? (
        <View className="gap-1">
          {balances.data.tokens.slice(0, 8).map((tok, i) => (
            <View className="flex-row justify-between" key={tok.mint ?? i}>
              <Text className="text-neutral-700 dark:text-neutral-200">
                {tok.amount !== null ? tok.amount.toLocaleString(locale, { maximumFractionDigits: 4 }) : '—'}{' '}
                {tok.symbol ?? '?'}
              </Text>
              <Text className="text-neutral-500">{tok.valueUsd !== null ? formatUsd(tok.valueUsd, locale) : '—'}</Text>
            </View>
          ))}
          <View className="flex-row justify-between pt-1">
            <Text className="font-semibold text-neutral-900 dark:text-white">{t.totalValue}</Text>
            <Text className="font-semibold text-neutral-900 dark:text-white">
              {formatUsd(balances.data.totalUsd, locale)}
            </Text>
          </View>
        </View>
      ) : null}
      <Text className="text-xs text-neutral-500">{t.walletBalanceNote}</Text>
    </Card>
  )
}
