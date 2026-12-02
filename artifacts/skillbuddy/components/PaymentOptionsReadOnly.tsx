/**
 * PaymentOptionsReadOnly — the client's REAL plan eligibility, read-only.
 *
 * GET /api/v1/jobs/{job_id}/payment-options already decides which plans this
 * client may use and why not (`available`, `message`). This card only states
 * that decision: Pay Now / Pay Later / Instalments, each eligible or not with
 * the server's own reason. There is NO button, no selection and no "pay" action
 * — the payment flow stays behind PAYMENT_UI_ENABLED.
 *
 * The card is absent while the endpoint is unavailable (404/403/405) or while
 * the backend has no options for this job, so it never shows an invented state.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import Price from '@/components/Price';
import { usePaymentOptions } from '@/hooks/usePaymentOptions';
import { buildPlanCards, type PlanMethod } from '@/lib/paymentPlans';

const TITLE: Record<PlanMethod, TranslationKey> = {
  PAY_NOW: 'plans_pay_now',
  PAY_LATER: 'plans_pay_later',
  INSTALLMENTS: 'plans_instalments',
};

interface Props {
  /** A numeric job id; null hides the card. */
  jobId: number | null;
  /** Only the client who owns the job sees its payment options. */
  visible?: boolean;
}

export default function PaymentOptionsReadOnly({ jobId, visible = true }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { status, data } = usePaymentOptions(visible ? jobId : null);
  const cards = useMemo(() => buildPlanCards(data), [data]);

  if (!visible || status !== 'ready' || !data) return null;
  if (!Array.isArray(data.options) || data.options.length === 0) return null;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.text }]}>{t('payopt_title')}</Text>
        {data.amount ? (
          <Price amount={data.amount} variant="compact" hidePoints muted />
        ) : null}
      </View>
      <Text style={[styles.sub, { color: c.mutedForeground }]}>{t('payopt_sub')}</Text>

      {cards.map((plan) => (
        <View key={plan.method} style={[styles.row, { borderColor: c.border }]}>
          <View style={styles.rowHeader}>
            <Feather
              name={plan.available ? 'check-circle' : 'slash'}
              size={13}
              color={plan.available ? c.primary : c.mutedForeground}
            />
            <Text style={[styles.planTitle, { color: c.text }]}>{t(TITLE[plan.method])}</Text>
            <View
              style={[
                styles.chip,
                { backgroundColor: plan.available ? c.primaryLight : c.muted },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: plan.available ? c.primary : c.mutedForeground },
                ]}
              >
                {plan.available ? t('payopt_eligible') : t('payopt_not_eligible')}
              </Text>
            </View>
          </View>

          {!plan.available ? (
            <Text style={[styles.reason, { color: c.mutedForeground }]}>
              {plan.reason ?? t('plans_not_available')}
            </Text>
          ) : (
            <View style={styles.detail}>
              {plan.method === 'INSTALLMENTS' &&
              plan.installments !== null &&
              plan.amountPerInstallment !== null ? (
                <>
                  <Text style={[styles.reason, { color: c.mutedForeground }]}>
                    {t('payopt_instalments_count', { n: plan.installments })}
                  </Text>
                  <Price
                    amount={plan.amountPerInstallment}
                    variant="compact"
                    hidePoints
                    trimCents={false}
                  />
                </>
              ) : plan.method === 'PAY_LATER' && plan.dueDays !== null ? (
                <Text style={[styles.reason, { color: c.mutedForeground }]}>
                  {t('payopt_due_in_days', { n: plan.dueDays })}
                </Text>
              ) : null}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    marginTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  sub: { fontFamily: 'Manrope_400Regular', fontSize: 11.5 },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 4,
  },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planTitle: { flex: 1, fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  chip: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 10.5 },
  reason: { fontFamily: 'Manrope_400Regular', fontSize: 11.5 },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
