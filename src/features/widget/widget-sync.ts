import { AppState, Platform } from 'react-native'
import { requestWidgetUpdate } from 'react-native-android-widget'

import { $sales, $settings } from '../caja/data-access/caja-store'
import { CAJA_HOY_WIDGET } from './caja-hoy-widget'
import { renderCajaHoy } from './widget-render'

let timer: ReturnType<typeof setTimeout> | undefined

function refresh() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    requestWidgetUpdate({ renderWidget: () => renderCajaHoy(), widgetName: CAJA_HOY_WIDGET }).catch(() => {})
  }, 300)
}

/**
 * Redraws the home-screen widget whenever a sale or the language changes, and when the app leaves the
 * foreground (which also picks up a network switch). The widget's own 30-minute update covers midnight.
 */
export function startWidgetSync() {
  if (Platform.OS !== 'android') return
  $sales.listen(refresh)
  $settings.listen(refresh)
  AppState.addEventListener('change', (state) => {
    if (state === 'background') refresh()
  })
}
