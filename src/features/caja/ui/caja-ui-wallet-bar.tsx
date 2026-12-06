import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { ellipsify } from '@/features/wallet/util/ellipsify'

export function CajaUiWalletBar({ label, connectLabel }: { label: string; connectLabel: string }) {
  const { account, connect } = useMobileWallet()
  const { cluster } = useAppCluster()
  const { tintColor } = useTheme()

  if (!account) {
    return <WalletUiConnectButton connect={connect}>{connectLabel}</WalletUiConnectButton>
  }
  return (
    <View className="flex-row items-center gap-2 rounded-2xl bg-neutral-100 px-4 py-3 dark:bg-neutral-900">
      <Ionicons color={tintColor} name="wallet-outline" size={18} />
      <Text className="flex-1 text-sm text-neutral-700 dark:text-neutral-200">
        {label} <Text className="font-semibold">{ellipsify(account.address, 4)}</Text>
      </Text>
      <Text className="rounded-full bg-neutral-200 px-2 py-0.5 text-xs text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
        {cluster.label}
      </Text>
    </View>
  )
}
