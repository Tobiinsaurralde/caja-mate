import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { ActivityIndicator, Image, Text, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { addSale, useSettings } from './data-access/caja-store'
import { proxy } from './data-access/proxy-client'
import { arsPerUsd, usePrices } from './data-access/use-prices'
import { useT } from './i18n'
import { datosText } from './i18n-datos'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { decide, type Reason } from './util/acceptance'
import { errorKind } from './util/offline'
import { arsToTokenAmount, formatArs, formatNumber, formatUsd, parseArs } from './util/amounts'
import { createReference, encodeTransferRequest, isAddress } from './util/solana-pay'

const EXAMPLES = [
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK' },
  { mint: '5pw5jABqGauY2eM34yij1UxvX2r1HGtkqyWRuZF9pump', symbol: 'FEPE' },
  { mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', symbol: 'TSLAx' },
  { mint: '6tnqQdQY8wV64NC6enkHt44jEuxRCAeKVeZWPMsrjSAD', symbol: 'QC' },
]

const STABLECOINS = new Map<string, 'usdc' | 'usdt'>([
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'usdc'],
  ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'usdt'],
  ['4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 'usdc'],
])

export function CajaFeatureToken() {
  const { t, reasons, locale, lang } = useT()
  const td = datosText[lang]
  const { account } = useMobileWallet()
  const { cluster } = useAppCluster()
  const { merchantName } = useSettings()
  const params = useLocalSearchParams<{ ars?: string }>()
  const [arsInput, setArsInput] = useState(params.ars ?? '')
  const [mintInput, setMintInput] = useState('')
  const [mint, setMint] = useState<string | null>(null)
  const [inputError, setInputError] = useState<string | null>(null)
  const prices = usePrices()

  const [seenArsParam, setSeenArsParam] = useState(params.ars)
  if (params.ars !== seenArsParam) {
    setSeenArsParam(params.ars)
    if (params.ars) setArsInput(params.ars)
  }

  const token = useQuery({
    enabled: !!mint && !STABLECOINS.has(mint),
    queryFn: () => proxy.token(mint!),
    queryKey: ['cg-token', mint],
    retry: false,
  })

  function check(value: string) {
    const v = value.trim()
    setMintInput(v)
    if (!isAddress(v)) {
      setMint(null)
      setInputError(t.invalidMint)
      return
    }
    setInputError(null)
    setMint(v)
  }

  const ars = parseArs(arsInput)
  const usdRate = arsPerUsd(prices.data)
  const saleUsd = ars && usdRate ? ars / usdRate : null
  const data = token.data
  const decision = data && saleUsd ? decide(data, saleUsd) : null
  const tokensToCharge =
    data?.priceUsd && saleUsd && decision?.accept && data.decimals !== null
      ? arsToTokenAmount(saleUsd * (1 + decision.discount), data.priceUsd, data.decimals)
      : null
  const firstBlock = decision?.reasons.find((r) => r.kind === 'block')

  function reasonText(r: Reason) {
    if (decision?.issuer && r.code === 'freezeAuthority') return td.freezeByIssuer
    if (decision?.issuer && r.code === 'mintAuthority') return td.mintByIssuer
    return reasons[r.code](r.value, locale)
  }

  function chargeInToken() {
    if (!account || !data || !tokensToCharge || !ars || data.decimals === null) return
    const reference = createReference()
    const url = encodeTransferRequest({
      amount: tokensToCharge,
      label: merchantName || 'Caja Mate',
      message: formatArs(ars, 'es-AR'),
      recipient: account.address,
      reference,
      splToken: data.mint,
    })
    const id = reference.slice(0, 12)
    addSale({
      amount: tokensToCharge,
      ars,
      arsPerToken: ars / Number(tokensToCharge),
      cluster: cluster.id,
      coingeckoId: data.coingeckoCoinId,
      createdAt: Date.now(),
      decimals: data.decimals,
      id,
      mint: data.mint,
      recipient: account.address,
      reference,
      status: 'pending',
      symbol: data.symbol,
      url,
    })
    router.push({ params: { sale: id }, pathname: '/' })
  }

  return (
    <ShellUiPage>
      <Card className="gap-4 p-5">
        <Card.Title className="text-xl font-bold">{t.tokenTitle}</Card.Title>
        <Text className="text-neutral-600 dark:text-neutral-300">{t.tokenHelp}</Text>
        <View className="flex-row items-center gap-2">
          <Text className="text-3xl font-bold text-neutral-400">$</Text>
          <TextInput
            accessibilityLabel={t.amountArs}
            className="flex-1 text-3xl font-bold text-neutral-900 dark:text-white"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setArsInput}
            placeholder="0"
            placeholderTextColor="#9CA3AF"
            value={arsInput}
          />
        </View>
        <Input
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setMintInput}
          onSubmitEditing={() => check(mintInput)}
          placeholder={t.mintPlaceholder}
          value={mintInput}
        />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button onPress={async () => check(await Clipboard.getStringAsync())} variant="outline">
              {t.paste}
            </Button>
          </View>
          <View className="flex-1">
            <Button isDisabled={!mintInput} onPress={() => check(mintInput)}>
              {t.check}
            </Button>
          </View>
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-neutral-500">{t.examples}</Text>
          {EXAMPLES.map((e) => (
            <Chip key={e.mint} onPress={() => check(e.mint)} size="sm" variant="secondary">
              {e.symbol}
            </Chip>
          ))}
        </View>
        {inputError ? <Text className="text-red-600">{inputError}</Text> : null}
      </Card>

      {mint && STABLECOINS.has(mint) ? (
        <Card className="gap-3 p-5">
          <Text className="text-neutral-700 dark:text-neutral-200">{t.stablecoin}</Text>
          <Button onPress={() => router.push({ params: { asset: STABLECOINS.get(mint) }, pathname: '/' })}>
            {t.chargeIn(STABLECOINS.get(mint) === 'usdt' ? 'USDT' : 'USDC')}
          </Button>
        </Card>
      ) : null}

      {token.isFetching ? (
        <View className="flex-row items-center gap-2 px-2">
          <ActivityIndicator />
          <Text className="text-neutral-500">{t.checking}</Text>
        </View>
      ) : null}

      {token.isError ? (
        <Card className="p-5">
          <View className="gap-3">
            <Text accessibilityLiveRegion="polite" className="text-red-600">
              {errorKind(token.error) === 'notFound'
                ? t.tokenNotFound
                : `${t.tokenError} ${t.errors[errorKind(token.error)]}`}
            </Text>
            {errorKind(token.error) !== 'notFound' ? (
              <Button onPress={() => void token.refetch()} size="sm" variant="secondary">
                {t.retry}
              </Button>
            ) : null}
          </View>
        </Card>
      ) : null}

      {data && !token.isFetching ? (
        <Card className="gap-4 p-5">
          <View className="flex-row items-center gap-3">
            {data.imageUrl ? (
              <Image source={{ uri: data.imageUrl }} style={{ borderRadius: 24, height: 48, width: 48 }} />
            ) : (
              <Ionicons color="#9CA3AF" name="ellipse" size={48} />
            )}
            <View className="flex-1">
              <Text className="text-xl font-bold text-neutral-900 dark:text-white">{data.symbol}</Text>
              {data.name.toLowerCase() !== data.symbol.toLowerCase() ? (
                <Text className="text-neutral-500">{data.name}</Text>
              ) : null}
            </View>
            <View className="items-end">
              <Text className="font-semibold text-neutral-900 dark:text-white">
                {data.priceUsd && usdRate ? formatArs(data.priceUsd * usdRate, locale) : '—'}
              </Text>
              <Text className="text-xs text-neutral-500">{data.priceUsd ? formatUsd(data.priceUsd, locale) : ''}</Text>
            </View>
          </View>

          {decision?.issuer ? (
            <View
              accessibilityLabel={td.issuerLabel(decision.issuer.kind, decision.issuer.programme)}
              className="gap-1 rounded-2xl bg-blue-50 p-3 dark:bg-blue-950"
            >
              <View className="flex-row items-center gap-2">
                <Ionicons color="#2563EB" name="shield-checkmark" size={18} />
                <Text className="flex-1 font-semibold text-blue-800 dark:text-blue-300">
                  {td.issuerLabel(decision.issuer.kind, decision.issuer.programme)}
                </Text>
              </View>
              <Text className="text-xs text-blue-800/80 dark:text-blue-300/80">{td.issuerSource}</Text>
            </View>
          ) : null}

          {decision ? (
            <View
              className={`flex-row items-center gap-3 rounded-2xl p-4 ${decision.accept ? 'bg-green-50 dark:bg-green-950' : 'bg-red-50 dark:bg-red-950'}`}
            >
              <Ionicons
                color={decision.accept ? '#16A34A' : '#DC2626'}
                name={decision.accept ? 'checkmark-circle' : 'close-circle'}
                size={32}
              />
              <Text
                className={`flex-1 text-lg font-bold ${decision.accept ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
              >
                {decision.accept
                  ? t.accept(`${formatNumber(decision.discount * 100, locale, 1)} %`)
                  : t.reject(firstBlock ? reasonText(firstBlock) : '')}
              </Text>
            </View>
          ) : null}

          {decision ? (
            <View className="gap-2">
              {decision.reasons.map((r) => (
                <View className="flex-row items-start gap-2" key={r.code}>
                  <Ionicons
                    color={r.kind === 'ok' ? '#16A34A' : r.kind === 'warn' ? '#D97706' : '#DC2626'}
                    name={r.kind === 'ok' ? 'checkmark' : r.kind === 'warn' ? 'warning-outline' : 'close'}
                    size={18}
                  />
                  <Text className="flex-1 text-neutral-700 dark:text-neutral-200">{reasonText(r)}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View className="gap-1 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-900">
            <Row label={t.rowPrice} value={data.priceUsd ? formatUsd(data.priceUsd, locale) : '—'} />
            <Row
              label={t.rowPool}
              value={
                decision?.mainPool
                  ? `${decision.mainPool.name} · ${formatUsd(decision.mainPool.reserveUsd, locale)}`
                  : '—'
              }
            />
            <Row label={t.rowHolders} value={data.holdersCount ? formatNumber(data.holdersCount, locale, 0) : '—'} />
            <Row
              label={t.rowScore}
              value={data.gtScore !== null ? `${formatNumber(data.gtScore, locale, 0)}/100` : '—'}
            />
          </View>

          {decision?.accept && tokensToCharge ? (
            <View className="gap-2">
              <Text className="text-neutral-500">{t.toCharge}</Text>
              <Text className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                {tokensToCharge} {data.symbol}
              </Text>
              {cluster.id === 'solana:mainnet' ? (
                <Button isDisabled={!account} onPress={chargeInToken} size="lg">
                  {t.chargeIn(data.symbol)}
                </Button>
              ) : (
                <Text className="text-xs text-neutral-500">{t.mainnetOnly}</Text>
              )}
            </View>
          ) : null}
        </Card>
      ) : null}
      <CajaUiAttribution />
    </ShellUiPage>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text className="text-neutral-500">{label}</Text>
      <Text className="flex-1 text-right text-neutral-800 dark:text-neutral-100">{value}</Text>
    </View>
  )
}
