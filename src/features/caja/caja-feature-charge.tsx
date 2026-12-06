import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { router, useLocalSearchParams } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useEffect, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { CajaFeatureChargeView } from './caja-feature-charge-view'
import { ASSETS, assetsFor, mintFor, type PayAsset } from './config'
import { addSale, useSales, useSettings } from './data-access/caja-store'
import { useArsRate } from './data-access/use-prices'
import { useT } from './i18n'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { CajaUiWalletBar } from './ui/caja-ui-wallet-bar'
import { arsToTokenAmount, formatArs, parseArs } from './util/amounts'
import { ensureNotifications } from './util/notify'
import { createReference, encodeTransferRequest } from './util/solana-pay'
import { useNow } from './util/use-now'

const RESUME_WINDOW_MS = 30 * 60 * 1000

export function CajaFeatureCharge() {
  const { t, locale } = useT()
  const { account } = useMobileWallet()
  const { cluster } = useAppCluster()
  const { merchantName } = useSettings()
  const sales = useSales()
  const params = useLocalSearchParams<{ sale?: string }>()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<string[]>([])
  const [input, setInput] = useState('')
  const available = assetsFor(cluster.id)
  const [asset, setAsset] = useState<PayAsset>('usdc')
  const selected = available.includes(asset) ? asset : available[0]
  const { rate, quote, marginPct, isError, refetch } = useArsRate(selected)
  const ars = parseArs(input)
  const info = ASSETS[selected]
  const amount = ars && rate ? arsToTokenAmount(ars, rate, info.decimals) : null
  const now = useNow(5000)

  const [seenSaleParam, setSeenSaleParam] = useState<string | undefined>(undefined)
  if (params.sale !== seenSaleParam) {
    setSeenSaleParam(params.sale)
    if (params.sale) setActiveId(params.sale)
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
    if (!account || !ars || !rate || !amount) return
    const reference = createReference()
    const splToken = mintFor(cluster.id, selected)
    const url = encodeTransferRequest({
      amount,
      label: merchantName || 'Caja Mate',
      message: formatArs(ars, 'es-AR'),
      recipient: account.address,
      reference,
      splToken,
    })
    const id = reference.slice(0, 12)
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

  const age = quote ? Math.max(0, Math.round(now / 1000 - quote.updatedAt)) : 0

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
              accessibilityLabel={ASSETS[a].symbol}
              color={a === selected ? 'accent' : 'default'}
              key={a}
              onPress={() => setAsset(a)}
              size="lg"
              variant={a === selected ? 'primary' : 'secondary'}
            >
              {ASSETS[a].symbol}
            </Chip>
          ))}
        </View>
        <View className="gap-1 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-900">
          <Text className="text-3xl font-bold text-blue-600 dark:text-blue-400">
            {amount ?? '—'} {info.symbol}
          </Text>
          {isError ? (
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 text-red-600">{t.pricesError}</Text>
              <Button onPress={() => void refetch()} size="sm" variant="secondary">
                {t.retry}
              </Button>
            </View>
          ) : rate ? (
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">
              {t.rateLine(info.symbol, formatArs(rate, locale), age)}
              {marginPct ? ` · ${t.marginLine(marginPct)}` : ''}
            </Text>
          ) : null}
        </View>
        {cluster.id !== 'solana:mainnet' ? <Text className="text-xs text-neutral-500">{t.devnetNote}</Text> : null}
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
