import { Stack } from 'expo-router/stack'

import { useT } from '@/features/caja/i18n'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function SettingsLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()
  const { t } = useT()

  return (
    <Stack
      screenOptions={{
        gestureEnabled: true,
        ...navigationHeaderOptions,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="settings-outline"
              tintColor={tintColor}
              title={t.tabSettings}
            />
          ),
          title: t.tabSettings,
        }}
      />
      <Stack.Screen
        name="cluster"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="server-outline"
              tintColor={tintColor}
              title={t.network}
            />
          ),
          title: t.network,
        }}
      />
    </Stack>
  )
}
