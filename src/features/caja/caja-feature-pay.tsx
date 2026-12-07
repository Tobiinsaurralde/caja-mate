import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation } from '@tanstack/react-query'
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
import { ASSETS, assetForMint } from './config'
import { PayError, payTransferRequest } from './data-access/pay-transfer-request'
import { usePrices } from './data-access/use-prices'
import { useT } from './i18n'
import { CajaUiAttribution } from './ui/caja-ui-attribution'
import { CajaUiWalletBar } from './ui/caja-ui-wallet-bar'
import { formatArs } from './util/amounts'
import { errorKind } from './util/offline'
import { parseTransferRequest, type TransferRequest } from './util/solana-pay'

function explorerUrl(signature: string, clusterId: string, rpcUrl: string) {
  if (clusterId === 'solana:mainnet') return `https://explorer.solana.com/tx/${signature}`
  if (clusterId === 'solana:localnet')
    return `https://explorer.solana.com/tx/${signature}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl)}`
  return `https://explorer.solana.com/tx/${signature}?cluster=${clusterId.replace('solana:', '')}`
}

export function CajaFeaturePay() {
  const { t, locale } = useT()
  const wallet = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const params = useLocalSearchParams<{ url?: string }>()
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
    pay.reset()
  }

  const [seenUrlParam, setSeenUrlParam] = useState<string | undefined>(undefined)
  if (params.url !== seenUrlParam) {
    setSeenUrlParam(params.url)
    if (params.url) apply(params.url)
  }

  const asset = request ? assetForMint(cluster.id, request.splToken) : null
  const arsNow =
    request?.amount && asset && prices.data?.[asset].ars ? Number(request.amount) * prices.data[asset].ars! : null
  const payErrorKind = pay.error && !(pay.error instanceof PayError) ? errorKind(pay.error) : null
  const payError = pay.error
    ? pay.error instanceof PayError
      ? t.payErrors[pay.error.code]
      : payErrorKind === 'offline' || payErrorKind === 'declined'
        ? t.errors[payErrorKind]
        : t.payErrors.generic
    : null

  return (
    <ShellUiPage>
      <CajaUiWalletBar connectLabel={t.connectPayer} label={t.payingFrom} />
      {request ? (
        <Card className="gap-3 p-5">
          <Text className="text-neutral-500">
            {t.payingTo(request.label ?? 'Solana Pay')} · {ellipsify(request.recipient, 4)}
          </Text>
          <Text className="text-4xl font-bold text-neutral-900 dark:text-white">
            {request.amount} {asset ? ASSETS[asset].symbol : request.splToken ? ellipsify(request.splToken, 4) : 'SOL'}
          </Text>
          {arsNow ? (
            <Text className="text-neutral-600 dark:text-neutral-300">{t.approxNow(formatArs(arsNow, locale))}</Text>
          ) : null}
          {!asset ? <Text className="text-amber-600">{t.unknownToken}</Text> : null}
          {request.message ? <Text className="text-neutral-500">{request.message}</Text> : null}
          {pay.isSuccess ? (
            <View className="items-center gap-2 py-4">
              <Ionicons color="#16A34A" name="checkmark-circle" size={80} />
              <Text className="text-2xl font-bold text-green-600">{t.paySent}</Text>
              <Button
                onPress={() => void Linking.openURL(explorerUrl(pay.data, cluster.id, cluster.url))}
                variant="ghost"
              >
                {t.viewExplorer}
              </Button>
            </View>
          ) : (
            <Button
              isDisabled={!wallet.account || pay.isPending || !request.amount}
              onPress={() => pay.mutate(request)}
              size="lg"
            >
              {t.signAndPay}
            </Button>
          )}
          {payError ? <Text className="text-red-600">{payError}</Text> : null}
          <Button
            onPress={() => {
              setRequest(null)
              setLink('')
              pay.reset()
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
