/**
 * PayPlanSchedule — what the chosen plan implies.
 *
 * Pay Later: the due date (today + 30 days) and a note that the whole amount is
 * due then. Instalments: the three rows (today, +1 month, +2 months) with the
 * exact amount each — the last row absorbs the rounding remainder.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import type { PlanSchedule } from '../types';
import { formatEur, formatIsoDate } from '../utils/priceCalculator';

interface Props {
  plan: 'pay_now' | 'pay_later' | 'instalments';
  schedule: PlanSchedule;
}

export default function PayPlanSchedule({ plan, schedule }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  if (plan === 'pay_later' && schedule.dueDateIso) {
    return (
      <View style={[styles.box, { backgroundColor: c.muted, borderColor: c.border }]}>
        <View style={styles.head}>
          <Feather name="calendar" size={14} color={c.primary} />
          <Text style={[styles.headText, { color: c.text }]}>
            {t('pay_plan_due_label')}: {formatIsoDate(schedule.dueDateIso)}
          </Text>
        </View>
        <Text style={[styles.note, { color: c.mutedForeground }]}>
          {t('pay_plan_due_note', { date: formatIsoDate(schedule.dueDateIso) })}
        </Text>
      </View>
    );
  }

  if (plan === 'instalments' && schedule.instalments && schedule.instalments.length > 0) {
    return (
      <View style={[styles.box, { backgroundColor: c.muted, borderColor: c.border }]}>
        <View style={styles.head}>
          <Feather name="calendar" size={14} color={c.primary} />
          <Text style={[styles.headText, { color: c.text }]}>{t('pay_plan_schedule_title')}</Text>
        </View>
        {schedule.instalments.map((row) => (
          <View key={row.index} style={styles.row}>
            <Text style={[styles.rowLabel, { color: c.mutedForeground }]} numberOfLines={1}>
              {t('pay_inst_n', { n: row.index })} · {formatIsoDate(row.dueDateIso)}
            </Text>
            <Text style={[styles.rowValue, { color: c.text }]}>{formatEur(row.amountCents)}</Text>
          </View>
        ))}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8, marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5, flex: 1 },
  note: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLabel: { fontFamily: 'Manrope_500Medium', fontSize: 12, flexShrink: 1 },
  rowValue: { fontFamily: 'Manrope_700Bold', fontSize: 12.5 },
});
