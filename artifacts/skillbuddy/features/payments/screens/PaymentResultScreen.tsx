/**
 * PaymentResultScreen — the four outcomes of the payment step.
 *
 *   mode=processing  full-screen THREE-DOT loader (DotsLoader, never the rotating
 *                    brand logo), back navigation disabled, the charge runs once
 *   mode=success     receipt: job, provider, plan, masked method, order summary,
 *                    transaction id, date, points, status "Task Assigned"
 *   mode=failure     reason + Try again (while the window is open) + Change method
 *   mode=expired     "Payment time expired — the task was not assigned" + Repost
 *
 * The charge is issued from here (not from the Payment screen) so the processing
 * state cannot be skipped: the screen is pushed first, then the request starts.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import DotsLoader from '@/components/DotsLoader';
import InlineLoader from '@/components/InlineLoader';
import PayPlanSchedule from '../components/PayPlanSchedule';
import { PayOrderSummaryCard } from '../components/PayOrderSummaryCard';
import { isMockPaymentJobId, MOCK_PAYMENT_JOB_ID } from '../constants/paymentRules';
import * as payments from '../services/paymentsService';
import type { PaymentMethodKind, PaymentPlan, PaymentReceipt } from '../types';
import { formatEur } from '../utils/priceCalculator';
import { receiptDateTime } from '../utils/time';

function asPlan(value: string | undefined): PaymentPlan {
  return value === 'pay_later' || value === 'instalments' ? value : 'pay_now';
}

function asMethod(value: string | undefined): PaymentMethodKind {
  const allowed: PaymentMethodKind[] = [
    'card',
    'google_pay',
    'apple_pay',
    'bank_transfer',
    'credit_points',
  ];
  return allowed.includes(value as PaymentMethodKind) ? (value as PaymentMethodKind) : 'card';
}

export default function PaymentResultScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{
    mode?: string;
    jobId?: string;
    plan?: string;
    method?: string;
    cardId?: string;
    save?: string;
    amount?: string;
    tx?: string;
    reason?: string;
  }>();

  const pick = (value: string | string[] | undefined): string | undefined =>
    Array.isArray(value) ? value[0] : value;

  const mode = pick(params.mode) ?? 'processing';
  const jobId = pick(params.jobId) ?? MOCK_PAYMENT_JOB_ID;
  const transactionId = pick(params.tx) ?? '';

  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(mode === 'success');
  const [windowOpen, setWindowOpen] = useState<boolean>(true);
  const [checkingWindow, setCheckingWindow] = useState(mode === 'failure');
  const [reposting, setReposting] = useState(false);

  const startedRef = useRef(false);

  /* ── processing: charge exactly once ─────────────────────────────────────── */
  useEffect(() => {
    if (mode !== 'processing') return;
    if (startedRef.current) return;
    startedRef.current = true;

    let alive = true;
    const cardId = pick(params.cardId) ?? '';
    const stagedId = cardId.startsWith('staged-') ? cardId : null;
    const savedId = cardId.length > 0 && !stagedId ? cardId : null;

    void (async () => {
      const outcome = await payments.createPayment({
        jobId,
        plan: asPlan(pick(params.plan)),
        method: asMethod(pick(params.method)),
        savedCardId: savedId,
        stagedCardId: stagedId,
        saveCard: pick(params.save) === '1',
        amountCents: Number(pick(params.amount) ?? 0) || 0,
      });
      if (!alive) return;

      if (outcome.status === 'succeeded') {
        router.replace(
          `/payment/result?mode=success&jobId=${encodeURIComponent(jobId)}&tx=${encodeURIComponent(
            outcome.receipt.transactionId
          )}` as any
        );
        return;
      }
      if (outcome.status === 'expired') {
        router.replace(`/payment/result?mode=expired&jobId=${encodeURIComponent(jobId)}` as any);
        return;
      }
      router.replace(
        `/payment/result?mode=failure&jobId=${encodeURIComponent(jobId)}&reason=${outcome.reason}` as any
      );
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  /* ── no back navigation while processing ─────────────────────────────────── */
  useEffect(() => {
    if (mode !== 'processing') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [mode]);

  /* ── success: read the stored receipt ────────────────────────────────────── */
  useEffect(() => {
    if (mode !== 'success') return;
    let alive = true;
    void payments.getReceipt(transactionId).then((row) => {
      if (!alive) return;
      setReceipt(row);
      setLoadingReceipt(false);
    });
    return () => {
      alive = false;
    };
  }, [mode, transactionId]);

  /* ── failure: is the 10-minute window still open? ────────────────────────── */
  useEffect(() => {
    if (mode !== 'failure') return;
    let alive = true;
    void payments.getJobPaymentStatus(jobId).then((status) => {
      if (!alive) return;
      setWindowOpen(status.status === 'short_listed' && Date.now() < status.expiresAtMs);
      setCheckingWindow(false);
    });
    return () => {
      alive = false;
    };
  }, [mode, jobId]);

  const goJobs = useCallback(() => router.replace('/(tabs)/jobs' as any), [router]);

  const repost = useCallback(() => {
    if (reposting) return;
    setReposting(true);
    void payments.requestRepostJob(jobId).then(() => {
      setReposting(false);
      router.replace('/(tabs)/jobs' as any);
    });
  }, [reposting, jobId, router]);

  const viewJob = useCallback(() => {
    const target = isMockPaymentJobId(jobId) ? MOCK_PAYMENT_JOB_ID : jobId;
    router.replace(`/job/${encodeURIComponent(target)}` as any);
  }, [jobId, router]);

  /* ── processing ──────────────────────────────────────────────────────────── */
  if (mode === 'processing') {
    return (
      <View style={[styles.root, styles.center, { backgroundColor: c.background }]}>
        <DotsLoader color={c.primary} size={12} gap={10} />
        <Text style={[styles.processingTitle, { color: c.text }]}>{t('pay_result_processing')}</Text>
        <Text style={[styles.processingNote, { color: c.mutedForeground }]}>
          {t('pay_result_processing_note')}
        </Text>
      </View>
    );
  }

  /* ── success / receipt ───────────────────────────────────────────────────── */
  if (mode === 'success') {
    return (
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <View style={{ height: insets.top + 8 }} />
        {loadingReceipt ? (
          <View style={[styles.center, { flex: 1 }]}>
            <InlineLoader />
          </View>
        ) : (
          <Animated.ScrollView
            entering={FadeIn.duration(220)}
            contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.successHead}>
              <View style={[styles.successIcon, { backgroundColor: c.successLight }]}>
                <Feather name="check" size={30} color={c.success} />
              </View>
              <Text style={[styles.successTitle, { color: c.text }]}>{t('pay_success_title')}</Text>
              <View style={[styles.statusChip, { backgroundColor: c.successLight }]}>
                <Text style={[styles.statusChipText, { color: c.success }]}>
                  {t('pay_success_status')}
                </Text>
              </View>
            </View>

            {receipt ? (
              <>
                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.cardTitle, { color: c.text }]}>{t('pay_receipt_title')}</Text>
                  {[
                    [t('pay_receipt_tx'), receipt.transactionId],
                    [t('pay_receipt_date'), receiptDateTime(receipt.paidAtMs)],
                    [t('pay_receipt_plan'), t(planLabelKey(receipt.plan))],
                    [t('pay_receipt_method'), receipt.methodLabel],
                    [t('pay_status_label'), t('pay_success_status')],
                  ].map(([label, value]) => (
                    <View key={label} style={styles.receiptRow}>
                      <Text style={[styles.receiptLabel, { color: c.mutedForeground }]}>{label}</Text>
                      <Text style={[styles.receiptValue, { color: c.text }]} numberOfLines={2}>
                        {value}
                      </Text>
                    </View>
                  ))}
                </View>

                <PayOrderSummaryCard order={receipt.order} />

                {receipt.plan !== 'pay_now' ? (
                  <PayPlanSchedule plan={receipt.plan} schedule={receipt.schedule} />
                ) : null}

                {receipt.plan !== 'pay_now' ? (
                  <Text style={[styles.pointsNote, { color: c.mutedForeground }]}>
                    {t('pay_receipt_total', { amount: formatEur(receipt.order.totalCents) })}
                  </Text>
                ) : null}

                <View style={styles.actions}>
                  <TouchableOpacity
                    style={[styles.secondary, { borderColor: c.border }]}
                    onPress={viewJob}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.secondaryText, { color: c.text }]}>{t('pay_view_job')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primary, { backgroundColor: c.primary }]}
                    onPress={goJobs}
                    activeOpacity={0.9}
                  >
                    <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                      {t('pay_done')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <Text style={[styles.bodyText, { color: c.mutedForeground }]}>
                {t('pay_err_generic')}
              </Text>
            )}
          </Animated.ScrollView>
        )}
      </View>
    );
  }

  /* ── expired ─────────────────────────────────────────────────────────────── */
  if (mode === 'expired' || (mode === 'failure' && !checkingWindow && !windowOpen)) {
    return (
      <View style={[styles.root, styles.center, { backgroundColor: c.background, paddingHorizontal: 24 }]}>
        <Animated.View entering={FadeInDown.duration(260)} style={styles.resultBlock}>
          <View style={[styles.resultIcon, { backgroundColor: c.destructiveLight }]}>
            <Feather name="x" size={30} color={c.destructive} />
          </View>
          <Text style={[styles.resultTitle, { color: c.text }]}>{t('pay_time_expired_title')}</Text>
          <Text style={[styles.resultNote, { color: c.mutedForeground }]}>
            {t('pay_expired_note')}
          </Text>
          <TouchableOpacity
            style={[styles.primary, styles.fullWidth, { backgroundColor: c.primary }]}
            onPress={repost}
            disabled={reposting}
            activeOpacity={0.9}
          >
            {reposting ? (
              <InlineLoader />
            ) : (
              <Feather name="refresh-cw" size={15} color={c.primaryForeground} />
            )}
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('pay_repost')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    );
  }

  /* ── failure ─────────────────────────────────────────────────────────────── */
  const reason = pick(params.reason);
  const reasonKey: TranslationKey =
    reason === 'bank' ? 'pay_err_bank' : reason === 'card' ? 'pay_err_card' : 'pay_err_generic';

  return (
    <View style={[styles.root, styles.center, { backgroundColor: c.background, paddingHorizontal: 24 }]}>
      <Animated.View entering={FadeInDown.duration(260)} style={styles.resultBlock}>
        <View style={[styles.resultIcon, { backgroundColor: c.destructiveLight }]}>
          <Feather name="alert-triangle" size={28} color={c.destructive} />
        </View>
        <Text style={[styles.resultTitle, { color: c.text }]}>{t('pay_fail_title')}</Text>
        <Text style={[styles.resultNote, { color: c.mutedForeground }]}>{t(reasonKey)}</Text>
        <Text style={[styles.resultNote, { color: c.mutedForeground }]}>{t('pay_fail_note')}</Text>

        <TouchableOpacity
          style={[styles.primary, styles.fullWidth, { backgroundColor: c.primary }]}
          onPress={() =>
            router.replace(`/payment?jobId=${encodeURIComponent(jobId)}` as any)
          }
          activeOpacity={0.9}
        >
          <Feather name="refresh-cw" size={15} color={c.primaryForeground} />
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('pay_retry')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.secondary, styles.fullWidth, { borderColor: c.border }]}
          onPress={() =>
            router.replace(`/payment?jobId=${encodeURIComponent(jobId)}` as any)
          }
          activeOpacity={0.85}
        >
          <Text style={[styles.secondaryText, { color: c.text }]}>{t('pay_change_method')}</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

function planLabelKey(plan: PaymentPlan): TranslationKey {
  if (plan === 'pay_later') return 'pay_plan_pay_later';
  if (plan === 'instalments') return 'pay_plan_instalments';
  return 'pay_plan_pay_now';
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  processingTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16, marginTop: 16 },
  processingNote: { fontFamily: 'Manrope_400Regular', fontSize: 12.5 },
  successHead: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  successIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  successTitle: { fontFamily: 'Manrope_700Bold', fontSize: 19 },
  statusChip: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  statusChipText: { fontFamily: 'Manrope_700Bold', fontSize: 11.5 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  cardTitle: { fontFamily: 'Manrope_700Bold', fontSize: 14, marginBottom: 2 },
  receiptRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  receiptLabel: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, width: 100 },
  receiptValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, flex: 1, textAlign: 'right' },
  pointsNote: { fontFamily: 'Manrope_500Medium', fontSize: 11.5, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  secondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  resultBlock: { alignItems: 'center', gap: 10, width: '100%' },
  resultIcon: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  resultTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18, textAlign: 'center' },
  resultNote: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  fullWidth: { width: '100%', flex: 0, marginTop: 6 },
  bodyText: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', padding: 24 },
});
