/**
 * PayCountdownBanner — the visible 10-minute payment deadline.
 *
 * Green while there is time, the web app's GOLD for the last two minutes (the
 * only "urgent" colour in this flow, per the theme rules) and red once expired.
 * The value comes from usePaymentCountdown, which counts from an absolute
 * timestamp; this component only renders it.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';

interface Props {
  label: string;
  expired: boolean;
  urgent: boolean;
  /** Optional one-line explanation under the timer. */
  note?: string;
}

export default function PayCountdownBanner({ label, expired, urgent, note }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const accent = expired ? c.destructive : urgent ? c.gold : c.success;
  const fill = expired ? c.destructiveLight : urgent ? c.goldLight : c.successLight;
  const text = expired ? c.destructive : urgent ? c.goldForeground : c.success;

  return (
    <View
      style={[styles.wrap, { backgroundColor: fill, borderColor: accent }]}
      accessibilityRole="timer"
      accessibilityLabel={`${t('pay_timer_label')} ${label}`}
    >
      <View style={styles.row}>
        <Feather name={expired ? 'alert-circle' : 'clock'} size={16} color={accent} />
        <Text style={[styles.label, { color: text }]} numberOfLines={2}>
          {expired ? t('pay_timer_expired') : t('pay_timer_label')}
        </Text>
        {!expired ? (
          <Text style={[styles.time, { color: accent }]} allowFontScaling={false}>
            {label}
          </Text>
        ) : null}
      </View>
      {note ? (
        <Text style={[styles.note, { color: c.mutedForeground }]} numberOfLines={2}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  time: { fontFamily: 'Manrope_700Bold', fontSize: 20, letterSpacing: 0.5 },
  note: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 15 },
});
