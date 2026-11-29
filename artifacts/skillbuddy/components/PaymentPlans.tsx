/**
 * PaymentPlans — the three real plans from GET /jobs/{id}/payment-options.
 *
 * Upfront (the backend's PAY_NOW), Pay Later and Instalments. Eligibility is the
 * backend's: a disabled plan carries the server's own `message` as its reason and
 * cannot be selected. There is no 20-job or €100 threshold in this file.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import { buildPlanCards, installmentPreview, payLaterDueDate, type PlanCard, type PlanMethod } from '@/lib/paymentPlans';
import type { PaymentOptionsResponse } from '@/types';
import { formatEuroAmount } from '@/lib/pricePoints';

const TITLE: Record<PlanMethod, TranslationKey> = {
  PAY_NOW: 'plans_pay_now',
  PAY_LATER: 'plans_pay_later',
  INSTALLMENTS: 'plans_instalments',
};

const DESC: Record<PlanMethod, TranslationKey> = {
  PAY_NOW: 'plans_pay_now_sub',
  PAY_LATER: 'plans_pay_later_sub',
  INSTALLMENTS: 'plans_instalments_sub',
};

export interface PaymentPlansProps {
  options: PaymentOptionsResponse | null;
  selected: PlanMethod | null;
  onSelect: (method: PlanMethod, card: PlanCard) => void;
  /** Hide the plan cards and show just the schedule (wallet reuse). */
  showScheduleOnly?: boolean;
}

export default function PaymentPlans({ options, selected, onSelect, showScheduleOnly }: PaymentPlansProps) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const cards = useMemo(() => buildPlanCards(options), [options]);
  const installments = cards.find((card) => card.method === 'INSTALLMENTS') ?? null;
  const payLater = cards.find((card) => card.method === 'PAY_LATER') ?? null;
  const preview = useMemo(() => installmentPreview(installments, Date.now()), [installments]);
  const laterDue = useMemo(() => payLaterDueDate(payLater, Date.now()), [payLater]);

  const schedule = () => (
    <View style={{ gap: 6 }}>
      {payLater?.available && laterDue ? (
        <Text style={[styles.scheduleLine, { color: c.mutedForeground }]}>
          {t('plans_due_on', { date: new Date(laterDue).toLocaleDateString() })}
        </Text>
      ) : null}
      {installments?.available && preview.length > 0 ? (
        <View style={[styles.scheduleBox, { borderColor: c.border }]}>
          <Text style={[styles.scheduleTitle, { color: c.text }]}>
            {t('plans_schedule_title', { n: preview.length })}
          </Text>
          {preview.map((row) => (
            <View key={row.labelIndex} style={styles.scheduleRow}>
              <Text style={[styles.scheduleLine, { color: c.mutedForeground }]}>
                {t('plans_instalment_n', { n: row.labelIndex })} ·{' '}
                {new Date(row.dateIso).toLocaleDateString()}
              </Text>
              <Text style={[styles.scheduleAmount, { color: c.text }]}>
                {formatEuroAmount(row.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (showScheduleOnly) return schedule();

  return (
    <View style={{ gap: 8 }}>
      {cards.map((card) => {
        const active = selected === card.method;
        return (
          <TouchableOpacity
            key={card.method}
            style={[
              styles.card,
              {
                backgroundColor: c.card,
                borderColor: active ? c.primary : c.border,
                opacity: card.available ? 1 : 0.6,
              },
            ]}
            onPress={() => card.available && onSelect(card.method, card)}
            disabled={!card.available}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: !card.available }}
          >
            <View style={[styles.radio, { borderColor: active ? c.primary : c.border }]}>
              {active ? <View style={[styles.dot, { backgroundColor: c.primary }]} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: c.text }]}>{t(TITLE[card.method])}</Text>
              <Text style={[styles.desc, { color: c.mutedForeground }]}>
                {t(DESC[card.method])}
              </Text>
              {!card.available ? (
                <Text style={[styles.reason, { color: c.mutedForeground }]}>
                  {card.reason ?? t('plans_not_available')}
                </Text>
              ) : null}
            </View>
            {!card.available ? <Feather name="lock" size={14} color={c.mutedForeground} /> : null}
          </TouchableOpacity>
        );
      })}
      {schedule()}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 13.5 },
  desc: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 2 },
  reason: { fontFamily: 'Manrope_500Medium', fontSize: 11, marginTop: 4 },
  scheduleLine: { fontFamily: 'Manrope_400Regular', fontSize: 11.5 },
  scheduleBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  scheduleTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  scheduleRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  scheduleAmount: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
});
