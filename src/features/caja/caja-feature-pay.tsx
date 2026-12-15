import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Linking, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { ASSETS, assetForMint, mintFor, SKR } from './config'
import { paySwap, prepareSwap, SwapError, swapCandidates } from './data-access/jupiter'
import { PayError, payTransferRequest } from './data-access/pay-transfer-request'
import { proxy } from './data-access/proxy-client'
import { arsPerUsd, usePrices } from './data-access/use-prices'
import { useT } from './i18n'
import { swapStrings } from './i18n-swap'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { CajaUiWalletBar } from './ui/caja-ui-wallet-bar'
import { decide } from './util/acceptance'
import { formatArs, formatNumber, fromBaseUnits } from './util/amounts'
import { errorKind } from './util/offline'
import { parseTransferRequest, type TransferRequest } from './util/solana-pay'

function explorerUrl(signature: string, clusterId: string, rpcUrl: string) {
  if (clusterId === 'solana:mainnet') return `https://explorer.solana.com/tx/${signature}`
  if (clusterId === 'solana:localnet')
    return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl)}`
  return `https://explorer.solana.com/tx/${signature}?cluster=${clusterId.replace('solana:', '')}`
}

// The MWA native module gives up on the wallet after its own fixed client timeout; React Native puts
// its reject code ("Timed out waiting for response") in `code` and the Java TimeoutException in `message`.
function isWalletTimeout(e: unknown): boolean {
  if (!(e instanceof Error)) return false
  const code = (e as { code?: unknown }).code
  return /timed out waiting for response|TimeoutException/i.test(`${String(code ?? '')} ${e.message}`)
}

/** Failures that signing again can fix: not our own validation errors, not a cancel in the wallet. */
function canRetry(e: unknown): boolean {
  if (!e || e instanceof PayError || e instanceof SwapError) return false
  return errorKind(e) !== 'declined'
}

export function CajaFeaturePay() {
  const { t, locale } = useT()
  const wallet = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const params = useLocalSearchParams<{ n?: string; url?: string }>()
  const [permission, requestPermission] = useCameraPermissions()
  const [request, setRequest] = useState<TransferRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const prices = usePrices()

  const pay = useMutation({
    mutationFn: (req: TransferRequest) =>
      payTransferRequest({
        account: wallet.account!,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
        request: req,
      }),
  })

  const swapPay = useMutation({
    mutationFn: (v: { inputMint: string; inPriceUsd: number; req: TransferRequest }) =>
      paySwap({
        account: wallet.account!,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
        inPriceUsd: v.inPriceUsd,
        inputMint: v.inputMint,
        outPriceUsd: prices.data!.usdc.usd!,
        request: v.req,
      }),
  })

  function resetPayments() {
    pay.reset()
    swapPay.reset()
  }

  function apply(value: string) {
    try {
      setRequest(parseTransferRequest(value))
      setError(null)
    } catch {
      setRequest(null)
      setError(t.badLink)
    }
  }

  function load(value: string) {
    apply(value)
    resetPayments()
  }

  // `n` changes on every "Pagar desde este teléfono", so the same open charge reloads after "Escanear otro".
  const urlParamKey = params.url ? `${params.n ?? ''}|${params.url}` : undefined
  const [seenUrlParam, setSeenUrlParam] = useState<string | undefined>(undefined)
  if (urlParamKey !== seenUrlParam) {
    setSeenUrlParam(urlParamKey)
    if (params.url) {
      setLink('')
      load(params.url)
    }
  }

  const asset = request ? assetForMint(cluster.id, request.splToken) : null
  const isSkr = cluster.id === 'solana:mainnet' && request?.splToken === SKR.mint
  const arsNow =
    request?.amount && asset && prices.data?.[asset].ars ? Number(request.amount) * prices.data[asset].ars! : null
  const payErrorKind = pay.error && !(pay.error instanceof PayError) ? errorKind(pay.error) : null
  const s = swapStrings(locale)
  const payError = pay.error
    ? pay.error instanceof PayError
      ? t.payErrors[pay.error.code]
      : isWalletTimeout(pay.error)
        ? s.walletTimeout
        : payErrorKind === 'offline' || payErrorKind === 'declined'
          ? t.errors[payErrorKind]
          : t.payErrors.generic
    : null
  const paidSignature = pay.data ?? swapPay.data
  const canSwap =
    !!request?.amount &&
    !!wallet.account &&
    !!prices.data?.usdc.usd &&
    cluster.id === 'solana:mainnet' &&
    request.splToken === mintFor(cluster.id, 'usdc')

  return (
    <ShellUiPage>
      <CajaUiWalletBar connectLabel={t.connectPayer} label={t.payingFrom} />
      {request ? (
        <Card className="gap-3 p-5">
          <Text className="text-neutral-500">
            {t.payingTo(request.label ?? 'Solana Pay')} · {ellipsify(request.recipient, 4)}
          </Text>
          <Text className="text-4xl font-bold text-neutral-900 dark:text-white">
            {request.amount}{' '}
            {asset
              ? ASSETS[asset].symbol
              : isSkr
                ? SKR.symbol
                : request.splToken
                  ? ellipsify(request.splToken, 4)
                  : 'SOL'}
          </Text>
          {arsNow ? (
            <Text className="text-neutral-600 dark:text-neutral-300">{t.approxNow(formatArs(arsNow, locale))}</Text>
          ) : null}
          {!asset && !isSkr ? <Text className="text-amber-600">{t.unknownToken}</Text> : null}
          {request.message ? <Text className="text-neutral-500">{request.message}</Text> : null}
          {paidSignature ? (
            <View className="items-center gap-2 py-4">
              <Ionicons color="#16A34A" name="checkmark-circle" size={80} />
              <Text className="text-2xl font-bold text-green-600">{t.paySent}</Text>
              <Button
                onPress={() => void Linking.openURL(explorerUrl(paidSignature, cluster.id, cluster.url))}
                variant="ghost"
              >
                {t.viewExplorer}
              </Button>
            </View>
          ) : (
            <Button
              isDisabled={!wallet.account || pay.isPending || swapPay.isPending || !request.amount}
              onPress={() => pay.mutate(request)}
              size="lg"
            >
              {t.signAndPay}
            </Button>
          )}
          {payError ? <Text className="text-red-600">{payError}</Text> : null}
          {canRetry(pay.error) ? <Text className="text-neutral-600 dark:text-neutral-300">{s.retryHint}</Text> : null}
          {canSwap && !paidSignature ? (
            <SwapOption
              error={swapPay.error}
              isPending={swapPay.isPending || pay.isPending}
              key={request.reference.join(',')}
              onPay={(inputMint, inPriceUsd) => swapPay.mutate({ inPriceUsd, inputMint, req: request })}
              payer={wallet.account!.address}
              request={request}
            />
          ) : null}
          <Button
            onPress={() => {
              setRequest(null)
              setLink('')
              resetPayments()
            }}
            variant="outline"
          >
            {t.scanAnother}
          </Button>
        </Card>
      ) : (
        <Card className="gap-4 p-5">
          <Card.Title className="text-xl font-bold">{t.payTitle}</Card.Title>
          <Text className="text-neutral-600 dark:text-neutral-300">{t.payHelp}</Text>
          {permission?.granted ? (
            <View className="h-72 overflow-hidden rounded-2xl">
              <CameraView
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  if (data.toLowerCase().startsWith('solana:')) load(data)
                }}
                style={{ flex: 1 }}
              />
            </View>
          ) : (
            <Button onPress={() => void requestPermission()} variant="secondary">
              {t.cameraPermission}
            </Button>
          )}
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setLink}
            placeholder={t.linkPlaceholder}
            value={link}
          />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button
                onPress={async () => {
                  const clip = await Clipboard.getStringAsync()
                  setLink(clip)
                  load(clip)
                }}
                variant="outline"
              >
                {t.pasteLink}
              </Button>
            </View>
            <View className="flex-1">
              <Button isDisabled={!link} onPress={() => load(link)}>
                {t.readLink}
              </Button>
            </View>
          </View>
          {error ? <Text className="text-red-600">{error}</Text> : null}
        </Card>
      )}
      <CajaUiAttribution />
    </ShellUiPage>
  )
}

function SwapOption({
  error,
  isPending,
  onPay,
  payer,
  request,
}: {
  error: Error | null
  isPending: boolean
  onPay: (inputMint: string, inPriceUsd: number) => void
  payer: string
  request: TransferRequest
}) {
  const { t, locale, reasons } = useT()
  const s = swapStrings(locale)
  const { client } = useAppCluster()
  const prices = usePrices()
  const [selected, setSelected] = useState<string | null>(null)
  const usdcUsd = prices.data?.usdc.usd ?? 1

  const balances = useQuery({
    queryFn: () => proxy.balances(payer),
    queryKey: ['swap-balances', payer],
    retry: 1,
  })
  const candidates =
    balances.data && request.splToken
      ? swapCandidates(balances.data, request.splToken, arsPerUsd(prices.data) ?? 0).slice(0, 6)
      : []
  const symbol = candidates.find((c) => c.mint === selected)?.symbol ?? ''

  const preview = useQuery({
    enabled: !!selected,
    queryFn: async () => {
      const token = await proxy.token(selected!)
      if (!token.priceUsd) return { noPrice: true as const }
      const decision = decide(token, Number(request.amount) * usdcUsd)
      if (!decision.accept) return { decision }
      const prepared = await prepareSwap({
        client,
        inPriceUsd: token.priceUsd,
        inputMint: selected!,
        outPriceUsd: usdcUsd,
        payer: payer as Parameters<typeof prepareSwap>[0]['payer'],
        request,
      })
      return { prepared, priceUsd: token.priceUsd }
    },
    queryKey: ['swap-preview', selected, request.reference[0], request.amount],
    refetchInterval: 20_000,
    retry: false,
  })

  function errorText(e: unknown): string {
    if (e instanceof SwapError) {
      const m = s.swapErrors[e.code]
      return typeof m === 'function' ? m(e.value ?? 0) : m
    }
    if (isWalletTimeout(e)) return s.walletTimeout
    const kind = errorKind(e)
    return kind === 'offline' || kind === 'declined' ? t.errors[kind] : t.payErrors.generic
  }

  const p = preview.data
  const blocked = p && 'decision' in p ? p.decision!.reasons.filter((r) => r.kind === 'block') : []

  return (
    <View className="gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
      <Text className="text-lg font-bold text-neutral-900 dark:text-white">{s.swapTitle}</Text>
      <Text className="text-neutral-500">{s.swapHelp}</Text>
      {balances.isLoading ? <Text className="text-neutral-500">{s.swapLoading}</Text> : null}
      {balances.isError ? <Text className="text-red-600">{s.swapBalancesError}</Text> : null}
      {balances.isSuccess && candidates.length === 0 ? <Text className="text-neutral-500">{s.swapNone}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {candidates.map((c) => (
          <Button
            key={c.mint}
            onPress={() => setSelected(c.mint)}
            size="sm"
            variant={c.mint === selected ? 'primary' : 'outline'}
          >
            {`${c.symbol} · ${formatArs(c.valueArs, locale)}`}
          </Button>
        ))}
      </View>
      {selected && preview.isLoading ? <Text className="text-neutral-500">{s.swapChecking}</Text> : null}
      {preview.error ? <Text className="text-red-600">{errorText(preview.error)}</Text> : null}
      {p && 'noPrice' in p ? <Text className="text-red-600">{s.swapNoPrice}</Text> : null}
      {blocked.length ? (
        <View className="gap-1">
          <Text className="text-red-600">{s.swapNotAccepted}</Text>
          {blocked.map((r) => (
            <Text className="text-red-600" key={r.code}>
              {reasons[r.code](r.value, locale)}
            </Text>
          ))}
        </View>
      ) : null}
      {p && 'prepared' in p && p.prepared ? (
        <View className="gap-1">
          <Text className="text-xl font-bold text-neutral-900 dark:text-white">
            {s.swapYouPay(
              formatNumber(Number(fromBaseUnits(BigInt(p.prepared.quote.inAmount), p.prepared.inDecimals)), locale, 6),
              symbol,
            )}
          </Text>
          <Text className="text-neutral-500">
            {s.swapMax(formatNumber(Number(fromBaseUnits(p.prepared.maxIn, p.prepared.inDecimals)), locale, 6), symbol)}
          </Text>
          <Text className="text-neutral-600 dark:text-neutral-300">{s.swapSpread(p.prepared.spread)}</Text>
          <Text className="text-neutral-500">
            {s.swapRoute(p.prepared.quote.routePlan.map((r) => r.swapInfo.label ?? '?').join(' → '))}
          </Text>
          <Button isDisabled={isPending} onPress={() => onPay(selected!, p.priceUsd)} size="lg">
            {s.swapPay(symbol)}
          </Button>
        </View>
      ) : null}
      {error ? <Text className="text-red-600">{errorText(error)}</Text> : null}
      {canRetry(error) ? <Text className="text-neutral-600 dark:text-neutral-300">{s.retryHint}</Text> : null}
    </View>
  )
}
