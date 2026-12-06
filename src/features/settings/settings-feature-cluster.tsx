import Ionicons from '@expo/vector-icons/Ionicons'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { useState } from 'react'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { Text, View } from 'react-native'

import { useT } from '@/features/caja/i18n'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { AppClusterSwitcher } from '@/features/core/ui/app-cluster-switcher'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

export function SettingsFeatureCluster() {
  const { cluster, clusters, resetClusters, updateClusterUrl } = useAppCluster()
  const { tintColor } = useTheme()
  const { t } = useT()
  const [selectedClusterId, setSelectedClusterId] = useState<SolanaClusterId>(cluster.id)
  const selectedCluster = clusters.find((item) => item.id === selectedClusterId) ?? clusters[0]
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<string | null>(null)
  const url = selectedCluster ? (draftUrls[selectedCluster.id] ?? selectedCluster.url) : ''

  return (
    <ShellUiPage>
      <Card className="gap-4 p-5">
        <Card.Body className="gap-1">
          <View className="flex-row items-center gap-2">
            <Ionicons color={tintColor} name="server-outline" size={22} />
            <Card.Title className="text-xl font-bold">{t.network}</Card.Title>
          </View>
          <Card.Description className="leading-relaxed">{t.networkHelp}</Card.Description>
        </Card.Body>
        <AppClusterSwitcher
          onSelectCluster={(clusterId) => {
            setSelectedClusterId(clusterId)
            setStatus(null)
          }}
          selectedClusterId={selectedClusterId}
        />
      </Card>
      {selectedCluster ? (
        <Card className="gap-4 p-5">
          <Card.Body className="gap-1">
            <View className="flex-row items-center gap-2">
              <Ionicons color={tintColor} name="link-outline" size={22} />
              <Card.Title className="text-xl font-bold">
                {t.rpcUrl} · {selectedCluster.label}
              </Card.Title>
            </View>
            <Card.Description className="leading-relaxed">{t.rpcUrlHelp}</Card.Description>
          </Card.Body>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onChangeText={(value) => {
              setDraftUrls((current) => ({
                ...current,
                [selectedCluster.id]: value,
              }))
            }}
            placeholder={t.rpcUrl}
            value={url}
          />
          {status ? <Text className="text-sm text-neutral-600 dark:text-neutral-300">{status}</Text> : null}
          <View className="gap-3">
            <Button
              variant="outline"
              onPress={() => {
                try {
                  updateClusterUrl(selectedCluster.id, url)
                  setDraftUrls((current) => {
                    const next = { ...current }
                    delete next[selectedCluster.id]
                    return next
                  })
                  setStatus(t.urlUpdated)
                } catch (error) {
                  setStatus(error instanceof Error ? error.message : t.urlUpdateFail)
                }
              }}
            >
              {t.updateUrl}
            </Button>
            <Button
              variant="ghost"
              onPress={() => {
                resetClusters()
                setDraftUrls({})
                setStatus(t.networksReset)
              }}
            >
              {t.resetNetworks}
            </Button>
          </View>
        </Card>
      ) : null}
    </ShellUiPage>
  )
}
