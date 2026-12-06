import * as Haptics from 'expo-haptics'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'

const CHANNEL = 'payments'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export async function ensureNotifications() {
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    importance: AndroidImportance.HIGH,
    lightColor: '#0F766E',
    name: 'Cobros',
    sound: 'default',
    vibrationPattern: [0, 200, 100, 200],
  })
  const current = await Notifications.getPermissionsAsync()
  if (!current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync()
}

export async function notifyPaid(title: string, body: string) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  await Notifications.scheduleNotificationAsync({
    content: { body, sound: 'default', title },
    trigger: { channelId: CHANNEL },
  })
}
