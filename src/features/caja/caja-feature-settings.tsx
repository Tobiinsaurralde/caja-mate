import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
import { WalletFeatureBalance } from '@/features/wallet/wallet-feature-balance'
import { CajaChargeSeekerBadge, useSeekerIdentity } from './caja-feature-charge-seeker'
import { PROXY_URL } from './config'
import { type Lang, updateSettings, useSettings } from './data-access/caja-store'
import { ProxyError, proxy } from './data-access/proxy-client'
import { useT } from './i18n'
import { useCobroT } from './i18n-cobro'
import { CajaUiWalletBar } from './ui/caja-ui-wallet-bar'

const LANGS: { id: Lang; label: string }[] = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'English' },
]

export function CajaFeatureSettings() {
  const { t } = useT()
  const { c } = useCobroT()
  const { account, disconnect } = useMobileWallet()
  const { cluster } = useAppCluster()
  const settings = useSettings()
  const seeker = useSeekerIdentity(account?.address)
  const queryClient = useQueryClient()
  const [name, setName] = useState(settings.merchantName)
  const [margin, setMargin] = useState(String(settings.marginPct))
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)

  const airdrop = useMutation({
    mutationFn: (address: string) => proxy.devnetFaucet(address),
    onSettled: () => {
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['get-balance'] }), 4000)
    },
  })

  const marginValue = Number(margin.replace(',', '.'))
  const marginValid = Number.isFinite(marginValue) && marginValue >= 0 && marginValue <= 50

  return (
    <View className="gap-6">
      {account ? (
        <>
          <WalletFeatureAccount account={account} disconnect={disconnect} />
          <Pressable
            accessibilityHint={t.tapToCopy}
            accessibilityRole="button"
            onPress={async () => {
              await Clipboard.setStringAsync(account.address)
              setCopied(true)
            }}
          >
            <Text className="px-1 text-xs text-neutral-500" selectable>
              {account.address}
            </Text>
            <Text className="px-1 text-xs text-neutral-400">{copied ? t.addressCopied : t.tapToCopy}</Text>
          </Pressable>
          <WalletFeatureBalance account={account} />
          <Card className="gap-2 p-5">
            <Card.Title className="text-lg font-bold">{c.seekerTitle}</Card.Title>
            {seeker.hasGenesis ? <CajaChargeSeekerBadge isPreview={seeker.isPreview} /> : null}
            {seeker.isLoading ? (
              <Text className="text-neutral-500">{c.seekerChecking}</Text>
            ) : seeker.isError ? (
              <Text className="text-amber-700 dark:text-amber-400">{c.seekerError}</Text>
            ) : (
              <>
                <Text className="text-neutral-600 dark:text-neutral-300">
                  {seeker.skrDomain ? c.skrName(seeker.skrDomain) : c.noSkrName}
                </Text>
                <Text className="text-neutral-600 dark:text-neutral-300">
                  {seeker.hasGenesis ? c.genesisYes : c.genesisNo}
                </Text>
                <Text className="text-xs text-neutral-500">{c.skrMainnetOnly}</Text>
              </>
            )}
          </Card>
          {cluster.id === 'solana:devnet' ? (
            <View className="gap-2">
              <Button
                isDisabled={airdrop.isPending}
                onPress={() => airdrop.mutate(account.address)}
                variant="secondary"
              >
                {t.airdrop}
              </Button>
              {airdrop.isSuccess ? <Text className="text-green-600">{t.airdropOk}</Text> : null}
              {airdrop.isError ? (
                <Text className="text-red-600">
                  {airdrop.error instanceof ProxyError && airdrop.error.status === 429 ? t.airdropLimit : t.airdropFail}
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <CajaUiWalletBar connectLabel={t.connectMerchant} label={t.chargingTo} />
      )}

      <Card className="gap-4 p-5">
        <Text className="text-neutral-500">{t.language}</Text>
        <View className="flex-row gap-2">
          {LANGS.map((l) => (
            <Chip
              color={settings.lang === l.id ? 'accent' : 'default'}
              key={l.id}
              onPress={() => updateSettings({ lang: l.id })}
              size="lg"
              variant={settings.lang === l.id ? 'primary' : 'secondary'}
            >
              {l.label}
            </Chip>
          ))}
        </View>
        <Text className="text-neutral-500">{t.merchantName}</Text>
        <Input
          onChangeText={(v) => {
            setName(v)
            setSaved(false)
          }}
          placeholder="Caja Mate"
          value={name}
        />
        <Text className="text-neutral-500">{t.margin}</Text>
        <Input
          inputMode="decimal"
          keyboardType="decimal-pad"
          onChangeText={(v) => {
            setMargin(v)
            setSaved(false)
          }}
          value={margin}
        />
        <Text className="text-xs text-neutral-500">{t.marginHelp}</Text>
        <Button
          isDisabled={!marginValid}
          onPress={() => {
            updateSettings({ marginPct: marginValue, merchantName: name.trim() })
            setSaved(true)
          }}
        >
          {saved ? t.saved : t.save}
        </Button>
        <Text className="text-xs text-neutral-500">
          {t.proxy}: {PROXY_URL}
        </Text>
      </Card>
    </View>
  )
}
