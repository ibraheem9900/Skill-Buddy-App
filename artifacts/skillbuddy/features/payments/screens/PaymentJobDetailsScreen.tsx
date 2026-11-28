/**
 * PaymentJobDetailsScreen — Job Details while the job is SHORT LISTED.
 *
 * After a bid is accepted the job is not assigned yet: the client must pay within
 * 10 minutes. This screen is the job-details surface for that state — the live
 * countdown and the "Complete payment" action live HERE, so a client who leaves
 * the payment screen and comes back to the job is never stranded.
 *
 * It is the demo job's details (`/job/pay-demo`); the real server job keeps its
 * own screen and its own backend status/actions.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import InlineLoader from '@/components/InlineLoader';
import PayCountdownBanner from '../components/PayCountdownBanner';
import PayJobSummaryCard from '../components/PayJobSummaryCard';
import { PayOrderSummaryCard } from '../components/PayOrderSummaryCard';
import { usePaymentCountdown } from '../hooks/usePaymentCountdown';
import * as payments from '../services/paymentsService';
import type { CancellationQuote, ClientOrderSummary, PaymentContext } from '../types';
import { buildClientOrderSummary, formatEur } from '../utils/priceCalculator';
import { CANCELLATION_FEE_CENTS } from '../constants/paymentRules';

interface Props {
  jobId: string;
}

export default function PaymentJobDetailsScreen({ jobId }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const showAlert = useAppAlert();

  const [context, setContext] = useState<PaymentContext | null>(null);
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reposting, setReposting] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [ctx, cancellation] = await Promise.all([
        payments.getPaymentContext(jobId),
        payments.getCancellationQuote(jobId),
      ]);
      if (!alive) return;
      setContext(ctx);
      setQuote(cancellation);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [jobId]);

  const openExpired = useCallback(() => {
    router.push(`/payment/result?mode=expired&jobId=${encodeURIComponent(jobId)}` as any);
  }, [router, jobId]);

  const countdown = usePaymentCountdown(context?.expiresAtMs ?? null, openExpired);

  const order: ClientOrderSummary = buildClientOrderSummary(context?.job.bidCents ?? 0);
  const assigned = context?.status === 'task_assigned';

  const confirmCancel = useCallback(() => {
    if (cancelling) return;
    showAlert({
      title: t('pay_cancel_fee_title'),
      // The fee is shown BEFORE the client confirms, with the exact wording.
      message: t('pay_cancel_fee_text'),
      icon: 'alert-triangle',
      buttons: [
        {
          text: t('pay_cancel_continue'),
          style: 'destructive',
          onPress: () => {
            setCancelling(true);
            void payments.cancelJobWithFee(jobId, t('pay_cancel_reason')).then((result) => {
              setCancelling(false);
              showAlert({
                title: t('pay_cancel_done_title'),
                message: t('pay_cancel_done_msg', {
                  fee: formatEur(result.quote.feeCents || CANCELLATION_FEE_CENTS),
                  refund: formatEur(result.quote.refundCents),
                }),
                icon: 'check-circle',
                buttons: [{ text: t('pay_ok'), onPress: () => router.back() }],
              });
            });
          },
        },
        { text: t('pay_keep_job'), style: 'cancel' },
      ],
    });
  }, [cancelling, showAlert, t, jobId, router]);

  const repost = useCallback(() => {
    if (reposting) return;
    setReposting(true);
    void payments.requestRepostJob(jobId).then(() => {
      setReposting(false);
      router.replace('/(tabs)/jobs' as any);
    });
  }, [reposting, jobId, router]);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t('pay_job_details_title')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading && !context ? (
        <View style={styles.center}>
          <InlineLoader />
        </View>
      ) : (
        <>
          <KeyboardAwareScrollViewCompat
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            bottomOffset={16}
          >
            <View
              style={[
                styles.statusChip,
                { backgroundColor: assigned ? c.successLight : c.goldLight, alignSelf: 'flex-start' },
              ]}
            >
              <Feather
                name={assigned ? 'check-circle' : 'clock'}
                size={12}
                color={assigned ? c.success : c.goldForeground}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: assigned ? c.success : c.goldForeground },
                ]}
              >
                {assigned ? t('pay_status_assigned') : t('pay_status_short_listed')}
              </Text>
            </View>

            {!assigned ? (
              <PayCountdownBanner
                label={countdown.label}
                expired={countdown.expired}
                urgent={countdown.urgent}
                note={t('pay_timer_note')}
              />
            ) : null}

            {context ? <PayJobSummaryCard job={context.job} /> : null}

            <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_summary_title')}</Text>
            <PayOrderSummaryCard order={order} />

            {!assigned ? (
              <TouchableOpacity
                style={[styles.cancel, { borderColor: c.border }]}
                onPress={confirmCancel}
                disabled={cancelling}
                activeOpacity={0.85}
              >
                <Feather name="x-circle" size={14} color={c.destructive} />
                <Text style={[styles.cancelText, { color: c.destructive }]}>
                  {t('pay_cancel_job')}
                </Text>
              </TouchableOpacity>
            ) : null}

            {quote ? (
              <Text style={[styles.quoteNote, { color: c.mutedForeground }]}>
                {quote.freeWindow
                  ? t('pay_cancel_free_window')
                  : t('pay_cancel_fee_note', { fee: formatEur(quote.feeCents) })}
              </Text>
            ) : null}
          </KeyboardAwareScrollViewCompat>

          <View
            style={[
              styles.bar,
              { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            {countdown.expired ? (
              <TouchableOpacity
                style={[styles.primary, { backgroundColor: c.primary }]}
                onPress={repost}
                disabled={reposting}
                activeOpacity={0.9}
              >
                {reposting ? (
                  <InlineLoader />
                ) : (
                  <Feather name="refresh-cw" size={15} color={c.primaryForeground} />
                )}
                <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                  {t('pay_repost')}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.primary, { backgroundColor: assigned ? c.muted : c.primary }]}
                onPress={() => router.push(`/payment?jobId=${encodeURIComponent(jobId)}` as any)}
                disabled={assigned}
                activeOpacity={0.9}
              >
                <Feather
                  name="credit-card"
                  size={15}
                  color={assigned ? c.mutedForeground : c.primaryForeground}
                />
                <Text
                  style={[
                    styles.primaryText,
                    { color: assigned ? c.mutedForeground : c.primaryForeground },
                  ]}
                  numberOfLines={1}
                >
                  {assigned ? t('pay_paid') : t('pay_await_cta')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  headerSpacer: { width: 40 },
  content: { padding: 16, paddingBottom: 32, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusText: { fontFamily: 'Manrope_700Bold', fontSize: 11.5 },
  sectionTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginTop: 6 },
  cancel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 4,
  },
  cancelText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  quoteNote: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 15, textAlign: 'center' },
  bar: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 14, flexShrink: 1 },
});
