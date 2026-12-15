import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import { router } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { useState } from 'react'
import { ActivityIndicator, Share, Text, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import {
  CajaChargePayee,
  CajaChargeSeekerBadge,
  txExplorerUrl,
  useCobroT,
  useSeekerIdentity,
} from './caja-feature-charge-seeker'
import { removeSale, type Sale } from './data-access/caja-store'
import { useWatchPayment } from './data-access/use-watch-payment'
import { useT } from './i18n'
import { formatArs } from './util/amounts'
import { parseTransferRequest } from './util/solana-pay'

function linkFields(url: string) {
  try {
    const { label, memo } = parseTransferRequest(url)
    return { label, memo }
  } catch {
    return { label: null, memo: null }
  }
}

export function CajaFeatureChargeView({ sale, onDone }: { sale: Sale; onDone: () => void }) {
  const { t, locale } = useT()
  const [copied, setCopied] = useState(false)
  const watch = useWatchPayment(sale, (s) => ({
    body: t.notifyBody(s.amount, s.symbol, formatArs(s.ars, locale)),
    title: t.notifyTitle,
  }))
  const paid = sale.status === 'paid'
  const { c } = useCobroT()
  const seeker = useSeekerIdentity(sale.recipient)
  const { label, memo } = linkFields(sale.url)
  const payee = seeker.skrDomain ?? label ?? 'Caja Mate'

  async function shareReceipt() {
    const message = c.receipt({
      amount: sale.amount,
      ars: formatArs(sale.ars, locale),
      date: new Date(sale.paidAt ?? sale.createdAt).toLocaleString(locale),
      memo,
      merchant: label ?? 'Caja Mate',
      symbol: sale.symbol,
      txUrl: sale.signature ? txExplorerUrl(sale.signature, sale.cluster) : null,
    })
    await Share.share({ message, title: c.receiptTitle }, { dialogTitle: c.shareReceipt })
  }

  return (
    <Card className="items-center gap-4 p-5">
      {seeker.hasGenesis ? <CajaChargeSeekerBadge isPreview={seeker.isPreview} /> : null}
      <Text className="text-4xl font-bold text-neutral-900 dark:text-white">{formatArs(sale.ars, locale)}</Text>
      <Text className="text-xl font-semibold text-blue-600 dark:text-blue-400">
        {sale.amount} {sale.symbol}
      </Text>
      {paid ? (
        <View className="items-center gap-2 py-6">
          <Ionicons color="#16A34A" name="checkmark-circle" size={110} />
          <Text className="text-3xl font-bold text-green-600">{t.paid}</Text>
          {sale.signature ? (
            <Text className="text-xs text-neutral-500">{`${sale.signature.slice(0, 20)}…`}</Text>
          ) : null}
          {memo ? <Text className="text-center text-xs text-neutral-500">{c.memoLine(memo)}</Text> : null}
        </View>
      ) : (
        <>
          <View className="rounded-2xl bg-white p-3">
            <QRCode size={240} value={sale.url} />
          </View>
          <CajaChargePayee name={payee} />
          {memo ? (
            <Text className="text-center text-sm text-neutral-600 dark:text-neutral-300">{c.memoLine(memo)}</Text>
          ) : null}
          <View className="flex-row items-center gap-2">
            <ActivityIndicator />
            <Text className="text-neutral-600 dark:text-neutral-300">{t.waiting}</Text>
          </View>
          {watch.isError ? (
            <Text accessibilityLiveRegion="polite" className="text-center text-sm text-amber-700 dark:text-amber-400">
              {t.watchOffline}
            </Text>
          ) : null}
        </>
      )}
      <View className="w-full gap-3">
        {!paid ? (
          <>
            <Button
              onPress={() => router.push({ params: { n: String(Date.now()), url: sale.url }, pathname: '/pay' })}
              variant="secondary"
            >
              {t.payHere}
            </Button>
            <Button
              onPress={async () => {
                await Clipboard.setStringAsync(sale.url)
                setCopied(true)
              }}
              variant="outline"
            >
              {copied ? t.copied : t.copyLink}
            </Button>
          </>
        ) : (
          <Button onPress={() => void shareReceipt()} variant="secondary">
            {c.shareReceipt}
          </Button>
        )}
        <Button
          onPress={() => {
            if (!paid) removeSale(sale.id)
            onDone()
          }}
          variant={paid ? 'primary' : 'ghost'}
        >
          {paid ? t.newCharge : t.cancel}
        </Button>
      </View>
    </Card>
  )
}
