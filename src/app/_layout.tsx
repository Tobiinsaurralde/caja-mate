import '../global.css'

import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router/js-tabs'
import type { ComponentProps } from 'react'

import { useT } from '@/features/caja/i18n'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'

type IconName = ComponentProps<typeof Ionicons>['name']

function tabIcon(name: string) {
  function TabIcon({ color, focused, size }: { color: unknown; focused: boolean; size: number }) {
    return <Ionicons color={color as string} name={(focused ? name : `${name}-outline`) as IconName} size={size} />
  }
  return TabIcon
}

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

function AppTabs() {
  const { backgroundColor, isDark, mutedColor, navigationHeaderOptions, tintColor } = useTheme()
  const { t } = useT()

  return (
    <Tabs
      screenOptions={{
        ...navigationHeaderOptions,
        headerShown: true,
        sceneStyle: { backgroundColor },
        tabBarActiveTintColor: tintColor,
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: mutedColor,
        tabBarStyle: {
          backgroundColor,
          borderTopColor: isDark ? '#1F2937' : '#E5E7EB',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ headerTitle: 'Caja Mate', tabBarIcon: tabIcon('cash'), title: t.tabCharge }}
      />
      <Tabs.Screen name="pay" options={{ tabBarIcon: tabIcon('scan'), title: t.tabPay }} />
      <Tabs.Screen name="token" options={{ tabBarIcon: tabIcon('shield-checkmark'), title: t.tabToken }} />
      <Tabs.Screen name="close" options={{ tabBarIcon: tabIcon('receipt'), title: t.tabClose }} />
      <Tabs.Screen
        name="settings"
        options={{ headerShown: false, tabBarIcon: tabIcon('settings'), title: t.tabSettings }}
      />
    </Tabs>
  )
}
