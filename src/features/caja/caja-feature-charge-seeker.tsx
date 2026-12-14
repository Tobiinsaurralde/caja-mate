import Ionicons from '@expo/vector-icons/Ionicons'
import { getPrimarySkrDomain } from '@solana-mobile/skr-domain'
import { hasSeekerGenesisToken } from '@solana-mobile/skr-genesis-token'
import { address as toAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { Chip } from 'heroui-native/chip'
import { Text, View } from 'react-native'

import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'
import { SEEKER_PREVIEW_ADDRESS } from './config'
import { useT } from './i18n'
import { cobroText } from './i18n-cobro'

const HOUR_MS = 60 * 60 * 1000

export function useCobroT() {
  const { lang, locale } = useT()
  return { c: cobroText[lang], locale }
}

/** Primary .skr name and Genesis Token of the shop's wallet. Both live on mainnet whatever cluster charges. */
export function useSeekerIdentity(wallet: string | null | undefined) {
  const owner = SEEKER_PREVIEW_ADDRESS ?? wallet ?? null
  const skr = useQuery({
    enabled: !!owner,
    queryFn: () => getPrimarySkrDomain(mainnetRpc, toAddress(owner!)),
    queryKey: ['get-primary-skr-domain', owner],
    staleTime: HOUR_MS,
  })
  const genesis = useQuery({
    enabled: !!owner,
    queryFn: () => hasSeekerGenesisToken(mainnetRpc, toAddress(owner!)),
    queryKey: ['has-seeker-genesis-token', owner],
    staleTime: HOUR_MS,
  })
  return {
    hasGenesis: genesis.data === true,
    isError: skr.isError || genesis.isError,
    isLoading: skr.isLoading || genesis.isLoading,
    isPreview: !!SEEKER_PREVIEW_ADDRESS,
    skrDomain: skr.data ?? null,
  }
}

export function CajaChargeSeekerBadge({ isPreview }: { isPreview: boolean }) {
  const { c } = useCobroT()
  return (
    <Chip className="self-center" color="success" size="sm" variant="soft">
      {isPreview ? `${c.seekerMerchant} (${c.preview})` : c.seekerMerchant}
    </Chip>
  )
}

export function CajaChargePayee({ name }: { name: string }) {
  const { c } = useCobroT()
  return (
    <View className="flex-row items-center gap-1">
      <Ionicons color="#16A34A" name="storefront-outline" size={16} />
      <Text className="font-semibold text-neutral-800 dark:text-neutral-100">{c.payTo(name)}</Text>
    </View>
  )
}

export function txExplorerUrl(signature: string, cluster: SolanaClusterId): string | null {
  if (cluster === 'solana:mainnet') return `https://solscan.io/tx/${signature}`
  if (cluster === 'solana:devnet') return `https://solscan.io/tx/${signature}?cluster=devnet`
  return null
}
