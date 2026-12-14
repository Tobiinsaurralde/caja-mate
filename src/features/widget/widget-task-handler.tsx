import type { WidgetTaskHandlerProps } from 'react-native-android-widget'

import { renderCajaHoy } from './widget-render'

export async function widgetTaskHandler({ renderWidget, widgetAction }: WidgetTaskHandlerProps) {
  switch (widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      renderWidget(renderCajaHoy())
      break
    default:
      break
  }
}
