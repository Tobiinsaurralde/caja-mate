import { createMMKV } from 'react-native-mmkv'

import { $sales, $settings } from '../caja/data-access/caja-store'
import { DEFAULT_CLUSTERS } from '../cluster/data-access/cluster-store'
import { APP_CLUSTER_STORAGE_KEY, APP_STORAGE_ID } from '../cluster/data-access/create-cluster-props'
import { CajaHoyWidget } from './caja-hoy-widget'
import { todaySummary } from './today'

const clusterStorage = createMMKV({ id: APP_STORAGE_ID })

function selectedClusterId(): string {
  try {
    const raw = clusterStorage.getString(APP_CLUSTER_STORAGE_KEY)
    const id = raw ? (JSON.parse(raw) as { clusterId?: string }).clusterId : undefined
    return id ?? 'solana:devnet'
  } catch {
    return 'solana:devnet'
  }
}

export function renderCajaHoy(now = Date.now()) {
  const clusterId = selectedClusterId()
  const clusterLabel =
    clusterId === 'solana:mainnet' ? null : (DEFAULT_CLUSTERS.find((c) => c.id === clusterId)?.label ?? clusterId)
  return (
    <CajaHoyWidget
      clusterLabel={clusterLabel}
      lang={$settings.get().lang}
      summary={todaySummary($sales.get(), clusterId, now)}
    />
  )
}
