import { useQuery } from '@tanstack/react-query'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { notifyPaid } from '../util/notify'
import { markSalePaid, type Sale } from './caja-store'
import { findPayment } from './find-payment'

export function useWatchPayment(sale: Sale | null, notifyText: (sale: Sale) => { title: string; body: string }) {
  const { client, cluster } = useAppCluster()
  const active = !!sale && sale.status === 'pending' && sale.cluster === cluster.id
  return useQuery({
    enabled: active,
    queryFn: async () => {
      const found = await findPayment(client, {
        amount: sale!.amount,
        decimals: sale!.decimals,
        mint: sale!.mint,
        recipient: sale!.recipient,
        reference: sale!.reference,
      })
      if (found?.valid) {
        markSalePaid(sale!.id, found.signature, found.blockTime ? found.blockTime * 1000 : Date.now())
        const { title, body } = notifyText(sale!)
        void notifyPaid(title, body)
      }
      return found
    },
    queryKey: ['watch-payment', sale?.id, cluster.id],
    refetchInterval: active ? 2500 : false,
    retry: false,
  })
}
