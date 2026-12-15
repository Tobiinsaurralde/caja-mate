import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { router, useLocalSearchParams } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useEffect, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { useCobroT, useSeekerIdentity } from './caja-feature-charge-seeker'
import { CajaFeatureChargeView } from './caja-feature-charge-view'
import { ASSETS, type ChargeAsset, chargeAssetsFor, mintFor, SKR } from './config'
import { addSale, useSales, useSettings } from './data-access/caja-store'
import { proxy } from './data-access/proxy-client'
import { arsPerUsd, useArsRate, usePrices } from './data-access/use-prices'
import { useT } from './i18n'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { CajaUiWalletBar } from './ui/caja-ui-wallet-bar'
import { arsToTokenAmount, formatArs, parseArs } from './util/amounts'
import { ensureNotifications } from './util/notify'
import { createReference, encodeTransferRequest, saleMemo } from './util/solana-pay'
import { errorKind, formatAge, quoteAgeS, quoteState } from './util/offline'
import { useNow } from './util/use-now'

const RESUME_WINDOW_MS = 30 * 60 * 1000

export function CajaFeatureCharge() {
  const { t, locale } = useT()
  const { c } = useCobroT()
  const { account } = useMobileWallet()
  const { cluster } = useAppCluster()
  const { merchantName } = useSettings()
  const sales = useSales()
  const params = useLocalSearchParams<{ sale?: string; asset?: string }>()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<string[]>([])
  const [input, setInput] = useState('')
  const available = chargeAssetsFor(cluster.id)
  const [asset, setAsset] = useState<ChargeAsset>('usdc')
  const selected = available.includes(asset) ? asset : available[0]
  const isSkr = selected === 'skr'
  const base = useArsRate(isSkr ? 'usdc' : selected)
  const prices = usePrices()
  const skrToken = useQuery({
    enabled: isSkr,
    queryFn: () => proxy.token(SKR.mint),
    queryKey: ['cg-token', SKR.mint],
    refetchInterval: 60_000,
    retry: 1,
  })
  const usdArs = arsPerUsd(prices.data)
  const skrUsd = skrToken.data?.priceUsd ?? null
  const { quote, marginPct } = base
  const rate = isSkr ? (skrUsd && usdArs ? skrUsd * usdArs * (1 + marginPct / 100) : null) : base.rate
  const isError = base.isError || (isSkr && skrToken.isError)
  const isFetching = base.isFetching || (isSkr && skrToken.isFetching)
  const error = isSkr && skrToken.isError ? skrToken.error : base.error
  const refetch = () => Promise.all([base.refetch(), isSkr ? skrToken.refetch() : null])
  const ars = parseArs(input)
  const info = isSkr ? SKR : ASSETS[selected]
  const seeker = useSeekerIdentity(account?.address)
  const now = useNow(5000)
  const freshness = quote ? quoteState(quote.updatedAt, now) : null
  const canPrice = !!rate && freshness !== 'expired'
  const amount = ars && rate && canPrice ? arsToTokenAmount(ars, rate, info.decimals) : null

  const [seenSaleParam, setSeenSaleParam] = useState<string | undefined>(undefined)
  if (params.sale !== seenSaleParam) {
    setSeenSaleParam(params.sale)
    if (params.sale) setActiveId(params.sale)
  }

  const [seenAssetParam, setSeenAssetParam] = useState<string | undefined>(undefined)
  if (params.asset !== seenAssetParam) {
    setSeenAssetParam(params.asset)
    if (params.asset && (available as string[]).includes(params.asset)) setAsset(params.asset as ChargeAsset)
  }

  // Android may kill the app while the wallet is in front; resume the newest open charge.
  const activeSale =
    sales.find((s) => s.id === activeId) ??
    sales
      .filter(
        (s) =>
          s.status === 'pending' &&
          s.cluster === cluster.id &&
          !dismissed.includes(s.id) &&
          now - s.createdAt < RESUME_WINDOW_MS,
      )
      .sort((x, y) => y.createdAt - x.createdAt)[0] ??
    null

  useEffect(() => {
    void ensureNotifications()
  }, [])

  function createCharge() {
    if (!account || !ars || !rate || !amount || !canPrice) return
    const reference = createReference()
    const id = reference.slice(0, 12)
    const splToken = isSkr ? SKR.mint : mintFor(cluster.id, selected)
    const arsLabel = formatArs(ars, 'es-AR')
    const url = encodeTransferRequest({
      amount,
      label: merchantName || seeker.skrDomain || 'Caja Mate',
      memo: saleMemo(id, arsLabel),
      message: `${arsLabel} ARS`,
      recipient: account.address,
      reference,
      splToken,
    })
    addSale({
      amount,
      ars,
      arsPerToken: rate,
      cluster: cluster.id,
      coingeckoId: info.coingeckoId,
      createdAt: Date.now(),
      decimals: info.decimals,
      id,
      mint: splToken,
      recipient: account.address,
      reference,
      status: 'pending',
      symbol: info.symbol,
      url,
    })
    setActiveId(id)
  }

  if (activeSale) {
    return (
      <ShellUiPage>
        <CajaFeatureChargeView
          onDone={() => {
            setDismissed((d) => [...d, activeSale.id])
            setActiveId(null)
            setInput('')
            router.setParams({ sale: undefined })
          }}
          sale={activeSale}
        />
        <CajaUiAttribution />
      </ShellUiPage>
    )
  }

  const age = formatAge(quote ? quoteAgeS(quote.updatedAt, now) : 0)

  return (
    <ShellUiPage>
      <CajaUiWalletBar connectLabel={t.connectMerchant} label={t.chargingTo} />
      <Card className="gap-4 p-5">
        <Text className="text-neutral-500">{t.amountArs}</Text>
        <View className="flex-row items-center gap-2">
          <Text className="text-4xl font-bold text-neutral-400">$</Text>
          <TextInput
            accessibilityLabel={t.amountArs}
            className="flex-1 text-5xl font-bold text-neutral-900 dark:text-white"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setInput}
            placeholder="0"
            placeholderTextColor="#9CA3AF"
            value={input}
          />
        </View>
        <Text className="text-neutral-500">{t.customerPaysIn}</Text>
        <View className="flex-row flex-wrap gap-2">
          {available.map((a) => (
            <Chip
              accessibilityLabel={a === 'skr' ? SKR.symbol : ASSETS[a].symbol}
              color={a === selected ? 'accent' : 'default'}
              key={a}
              onPress={() => setAsset(a)}
              size="lg"
              variant={a === selected ? 'primary' : 'secondary'}
            >
              {a === 'skr' ? SKR.symbol : ASSETS[a].symbol}
            </Chip>
          ))}
        </View>
        <View className="gap-1 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-900">
          <Text className="text-3xl font-bold text-blue-600 dark:text-blue-400">
            {amount ?? '—'} {info.symbol}
          </Text>
          {rate ? (
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">
              {t.rateLine(info.symbol, formatArs(rate, locale), age)}
              {marginPct ? ` · ${t.marginLine(marginPct)}` : ''}
            </Text>
          ) : null}
          {isError || freshness === 'expired' ? (
            <View className="flex-row items-center gap-2 pt-1">
              <Text
                accessibilityLiveRegion="polite"
                className={`flex-1 text-sm ${freshness === 'stale' || freshness === 'fresh' ? 'text-amber-700 dark:text-amber-400' : 'text-red-600'}`}
              >
                {freshness === 'expired'
                  ? t.quoteExpired
                  : quote
                    ? t.offlineQuote(age)
                    : `${isSkr && skrToken.isError ? c.skrPriceError : t.pricesError} ${t.errors[errorKind(error)]}`}
              </Text>
              <Button isDisabled={isFetching} onPress={() => void refetch()} size="sm" variant="secondary">
                {t.retry}
              </Button>
            </View>
          ) : null}
        </View>
        {cluster.id !== 'solana:mainnet' ? <Text className="text-xs text-neutral-500">{t.devnetNote}</Text> : null}
        {isSkr ? <Text className="text-xs text-neutral-500">{c.skrMainnetOnly}</Text> : null}
        <Button isDisabled={!account || !amount} onPress={createCharge} size="lg">
          {t.generateQr}
        </Button>
        <Button
          onPress={() => router.push({ params: ars ? { ars: String(ars) } : {}, pathname: '/token' })}
          variant="ghost"
        >
          {t.otherToken}
        </Button>
      </Card>
      <CajaUiAttribution />
    </ShellUiPage>
  )
}
