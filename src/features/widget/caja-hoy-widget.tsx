import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget'

import type { Lang } from '../caja/data-access/caja-store'
import { widgetText } from '../caja/i18n-widget'
import { formatArs } from '../caja/util/amounts'
import type { TodaySummary } from './today'

export const CAJA_HOY_WIDGET = 'CajaDeHoy'

const TEAL = '#0F766E'
const CREAM = '#FFF8E7'
const GREEN = '#8DC63F'
const MUTED = '#CDE7E2'

export interface CajaHoyWidgetProps {
  /** Shown as a tag when the shop is not on mainnet, so test money is never mistaken for real. */
  clusterLabel: string | null
  lang: Lang
  summary: TodaySummary
}

export function CajaHoyWidget({ clusterLabel, lang, summary }: CajaHoyWidgetProps) {
  const t = widgetText[lang]
  const locale = lang === 'en' ? 'en-US' : 'es-AR'
  const detail = [
    t.paid(summary.paidCount),
    summary.pendingCount > 0 ? t.pending(summary.pendingCount) : null,
    clusterLabel,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'caja-mate://close' }}
      style={{
        alignItems: 'center',
        backgroundColor: TEAL,
        borderRadius: 24,
        flexDirection: 'row',
        height: 'match_parent',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        width: 'match_parent',
      }}
    >
      <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center' }}>
        <FlexWidget style={{ alignItems: 'center', flexDirection: 'row' }}>
          <ImageWidget
            image={require('../../../assets/images/android-icon-foreground.png')}
            imageHeight={36}
            imageWidth={36}
          />
          <TextWidget style={{ color: MUTED, fontSize: 14, fontWeight: '600', marginLeft: 2 }} text={t.title} />
        </FlexWidget>
        <TextWidget
          maxLines={1}
          style={{ adjustsFontSizeToFit: true, color: CREAM, fontSize: 30, fontWeight: '700', marginTop: 2 }}
          text={formatArs(summary.totalArs, locale)}
        />
        <TextWidget maxLines={1} style={{ color: MUTED, fontSize: 13 }} text={detail} truncate="END" />
      </FlexWidget>
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'caja-mate://' }}
        style={{
          alignItems: 'center',
          backgroundColor: GREEN,
          borderRadius: 20,
          justifyContent: 'center',
          marginLeft: 12,
          paddingHorizontal: 18,
          paddingVertical: 12,
        }}
      >
        <TextWidget style={{ color: TEAL, fontSize: 16, fontWeight: '700' }} text={t.charge} />
      </FlexWidget>
    </FlexWidget>
  )
}
