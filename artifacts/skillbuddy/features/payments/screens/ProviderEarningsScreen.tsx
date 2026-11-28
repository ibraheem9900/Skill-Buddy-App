/**
 * ProviderEarningsScreen — the PROVIDER side of the money flow.
 *
 * Two things the specification asks for live here:
 *   1. the payout breakdown of the accepted bid (bid − platform fee − commission,
 *      by FORMULA, plus the VAT-responsibility note);
 *   2. the "I have arrived" step: pressing it sends the client a mock
 *      notification ("Your SkillBuddy provider has arrived") and starts a 5-minute
 *      response window. If the client does not respond, "Cancel job" unlocks.
 *
 * Dummy logic only — the notification is a local mock record, and the timer is an
 * absolute deadline, so a backgrounded app shows the true remaining time.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import InlineLoader from '@/components/InlineLoader';
import PayJobSummaryCard from '../components/PayJobSummaryCard';
import { PayProviderSummaryCard } from '../components/PayOrderSummaryCard';
import { usePaymentCountdown } from '../hooks/usePaymentCountdown';
import { DEMO_PAYMENT_JOB_ID } from '../constants/paymentRules';
import * as payments from '../services/paymentsService';
import type { ArrivalState, PaymentJobSummary, ProviderPayout } from '../types';

export default function ProviderEarningsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const showAlert = useAppAlert();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const rawJobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;
  const jobId = rawJobId && rawJobId.length > 0 ? rawJobId : DEMO_PAYMENT_JOB_ID;

  const [job, setJob] = useState<PaymentJobSummary | null>(null);
  const [payout, setPayout] = useState<ProviderPayout | null>(null);
  const [arrival, setArrival] = useState<ArrivalState | null>(null);
  const [notified, setNotified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [earnings, existing] = await Promise.all([
        payments.getProviderEarnings(jobId),
        payments.getArrivalState(jobId),
      ]);
      if (!alive) return;
      setJob(earnings.job);
      setPayout(earnings.payout);
      setArrival(existing);
      setNotified(existing !== null);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [jobId]);

  const unlockCancel = useCallback(() => {
    setArrival((current) => (current ? { ...current, cancelEnabled: true } : current));
  }, []);

  const countdown = usePaymentCountdown(arrival?.responseDeadlineMs ?? null, unlockCancel);

  const arrive = useCallback(() => {
    if (marking) return;
    setMarking(true);
    void payments.markArrived(jobId).then((state) => {
      setMarking(false);
      setArrival(state);
      setNotified(true);
    });
  }, [marking, jobId]);

  const confirmCancel = useCallback(() => {
    showAlert({
      title: t('pay_cancel_fee_title'),
      message: t('pay_cancel_fee_text'),
      icon: 'alert-triangle',
      buttons: [
        {
          text: t('pay_cancel_continue'),
          style: 'destructive',
          onPress: () => {
            void payments.cancelJobWithFee(jobId, t('pay_cancel_reason')).then(() => {
              showAlert({
                title: t('pay_cancel_done_title'),
                message: t('pay_cancel_done_msg', {
                  fee: '€5.00',
                  refund: '€0.00',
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
  }, [showAlert, t, jobId, router]);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t('pay_provider_title')}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading && !payout ? (
        <View style={styles.center}>
          <InlineLoader />
        </View>
      ) : (
        <KeyboardAwareScrollViewCompat contentContainerStyle={styles.content} bottomOffset={16}>
          {job ? <PayJobSummaryCard job={job} /> : null}

          <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_provider_note')}</Text>
          {payout ? <PayProviderSummaryCard payout={payout} /> : null}

          <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_arrive_title')}</Text>

          {notified ? (
            <Animated.View
              entering={FadeIn.duration(220)}
              style={[styles.notification, { backgroundColor: c.primaryLight, borderColor: c.primary }]}
            >
              <Feather name="bell" size={15} color={c.primary} />
              <View style={styles.notificationBody}>
                <Text style={[styles.notificationLabel, { color: c.primary }]}>
                  {t('pay_arrive_notified')}
                </Text>
                <Text style={[styles.notificationText, { color: c.text }]}>
                  {t('pay_arrive_sent')}
                </Text>
              </View>
            </Animated.View>
          ) : null}

          {arrival ? (
            <Animated.View entering={FadeInDown.duration(220)} style={styles.arrivalBox}>
              <Text style={[styles.arrivalLabel, { color: c.mutedForeground }]}>
                {t('pay_arrive_timer')}
              </Text>
              <Text
                style={[
                  styles.arrivalTimer,
                  { color: countdown.expired ? c.destructive : countdown.urgent ? c.gold : c.text },
                ]}
                allowFontScaling={false}
              >
                {countdown.label}
              </Text>
              <Text style={[styles.arrivalNote, { color: c.mutedForeground }]}>
                {countdown.expired ? t('pay_arrive_no_response') : t('pay_arrive_wait')}
              </Text>
            </Animated.View>
          ) : null}

          {!arrival ? (
            <TouchableOpacity
              style={[styles.primary, { backgroundColor: c.primary }]}
              onPress={arrive}
              disabled={marking}
              activeOpacity={0.9}
            >
              {marking ? (
                <InlineLoader />
              ) : (
                <Feather name="map-pin" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.primaryText, { color: c.primaryForeground }]}>
                {t('pay_arrive_cta')}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.primary,
                { backgroundColor: countdown.expired ? c.destructive : c.muted },
              ]}
              onPress={confirmCancel}
              disabled={!countdown.expired}
              activeOpacity={0.9}
            >
              <Feather
                name="x-circle"
                size={15}
                color={countdown.expired ? '#FFFFFF' : c.mutedForeground}
              />
              <Text
                style={[
                  styles.primaryText,
                  { color: countdown.expired ? '#FFFFFF' : c.mutedForeground },
                ]}
              >
                {t('pay_arrive_cancel')}
              </Text>
            </TouchableOpacity>
          )}
        </KeyboardAwareScrollViewCompat>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  headerSpacer: { width: 40 },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginTop: 6 },
  notification: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  notificationBody: { flex: 1, gap: 2 },
  notificationLabel: { fontFamily: 'Manrope_700Bold', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6 },
  notificationText: { fontFamily: 'Manrope_500Medium', fontSize: 12.5, lineHeight: 17 },
  arrivalBox: { alignItems: 'center', gap: 2, paddingVertical: 10 },
  arrivalLabel: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  arrivalTimer: { fontFamily: 'Manrope_700Bold', fontSize: 30, letterSpacing: 1 },
  arrivalNote: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, textAlign: 'center' },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
});
