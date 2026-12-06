import { Linking, Pressable, Text } from 'react-native'

import { COINGECKO_ATTRIBUTION_URL } from '../config'
import { useT } from '../i18n'

export function CajaUiAttribution() {
  const { t } = useT()
  return (
    <Pressable
      accessibilityLabel={`${t.attribution} CoinGecko`}
      accessibilityRole="link"
      className="items-center py-3"
      onPress={() => void Linking.openURL(COINGECKO_ATTRIBUTION_URL)}
    >
      <Text className="text-xs text-neutral-500">
        {t.attribution} <Text className="font-semibold text-[#8DC63F]">CoinGecko</Text>
      </Text>
    </Pressable>
  )
}
