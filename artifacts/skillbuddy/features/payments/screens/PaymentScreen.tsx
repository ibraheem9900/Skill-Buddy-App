/**
 * PaymentScreen — the client's payment step after a bid is accepted.
 *
 * Order of the screen, exactly as specified:
 *   header + 10-minute countdown
 *   A) job summary (service, provider, date/slot, address)
 *   B) Choose payment plan (Pay Now / Pay Later / Instalments, with locked states)
 *   C) Payment method (saved card, new card, Google Pay, Apple Pay, bank, credits)
 *   D) Order summary (bid = total, VAT broken out, fee struck through)
 *   E) sticky pay bar
 *
 * EVERY value comes from features/payments/services/paymentsService — no mock
 * data is imported here. The only mock-aware code is the TEMPORARY test panel at
 * the bottom, guarded by PAYMENT_MOCK_CONTROLS_ENABLED.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import DotsLoader from '@/components/DotsLoader';
import PayCountdownBanner from '../components/PayCountdownBanner';
import PayJobSummaryCard from '../components/PayJobSummaryCard';
import PayPlanCard from '../components/PayPlanCard';
import PayMethodRow from '../components/PayMethodRow';
import {
  PayOrderSummaryCard,
} from '../components/PayOrderSummaryCard';
import PayPlanSchedule from '../components/PayPlanSchedule';
import PayTestControlsPanel from '../components/PayTestControlsPanel';
import PaymentPlans from '@/components/PaymentPlans';
import { usePaymentOptions } from '@/hooks/usePaymentOptions';
import { buildPlanCards, type PlanMethod } from '@/lib/paymentPlans';
import { usePaymentCountdown } from '../hooks/usePaymentCountdown';
import { usePaymentStoreVersion } from '../hooks/usePaymentStore';
import {
  DEMO_PAYMENT_JOB_ID,
  PAYMENT_MOCK_CONTROLS_ENABLED,
  MOCK_PAYMENT_JOB_ID,
} from '../constants/paymentRules';
import * as payments from '../services/paymentsService';
import type {
  ClientOrderSummary,
  CreditBalance,
  Eligibility,
  MockControls,
  PaymentContext,
  PaymentMethodKind,
  PaymentPlan,
  PlanSchedule,
  SavedCard,
  StagedCard,
} from '../types';
import {
  amountDueNowCents,
  buildClientOrderSummary,
  buildPlanSchedule,
  canPayWithCredits,
  creditPointsToCents,
  formatEur,
  planOption,
} from '../utils/priceCalculator';
import { describeCard } from '@/lib/cardDisplay';

export default function PaymentScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ jobId?: string; plan?: string }>();
  const rawJobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;
  const jobId = rawJobId && rawJobId.length > 0 ? rawJobId : DEMO_PAYMENT_JOB_ID;

  const [context, setContext] = useState<PaymentContext | null>(null);
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [staged, setStaged] = useState<StagedCard | null>(null);
  const [credits, setCredits] = useState<CreditBalance | null>(null);
  const [controls, setControls] = useState<MockControls | null>(null);
  const [loading, setLoading] = useState(true);

  const [plan, setPlan] = useState<PaymentPlan>('pay_now');
  const [method, setMethod] = useState<PaymentMethodKind | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const expiredRef = useRef(false);

  const version = usePaymentStoreVersion();

  // The REAL plans (GET /jobs/{id}/payment-options). Only a numeric job id has
  // that endpoint; the demo route keeps the fixture-driven cards.
  const numericJobId = /^\d+$/.test(jobId) ? Number(jobId) : null;
  const paymentOptions = usePaymentOptions(numericJobId);
  const realOptions = paymentOptions.status === 'ready' ? paymentOptions.data : null;
  const selectedPlanMethod: PlanMethod =
    plan === 'pay_later' ? 'PAY_LATER' : plan === 'instalments' ? 'INSTALLMENTS' : 'PAY_NOW';

  // One loader for every data source; re-runs when a test control or a staged
  // card changes (see usePaymentStoreVersion).
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      const [ctx, elig, saved, balance, mockControls, stagedCard] = await Promise.all([
        payments.getPaymentContext(jobId),
        payments.getEligibility(),
        payments.getSavedCards(),
        payments.getCreditBalance(),
        payments.getMockControls(),
        payments.getStagedCard(jobId),
      ]);
      if (!alive) return;
      setContext(ctx);
      setEligibility(elig);
      setCards(saved);
      setCredits(balance);
      setControls(mockControls);
      setStaged(stagedCard);
      setSelectedCardId((current) => {
        if (stagedCard) return stagedCard.id;
        if (current && saved.some((card) => card.id === current)) return current;
        return saved.find((card) => card.isDefault)?.id ?? saved[0]?.id ?? null;
      });
      setMethod((current) => current ?? (saved.length > 0 ? 'card' : null));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [jobId, version]);

  // Coming back from Add Card: forget a submitting flag that a previous attempt
  // left behind, so the bar is never stuck disabled.
  useFocusEffect(
    useCallback(() => {
      submittingRef.current = false;
      setSubmitting(false);
    }, [])
  );

  const totalCents = context?.job.bidCents ?? 0;
  const order: ClientOrderSummary = useMemo(
    () => buildClientOrderSummary(totalCents),
    [totalCents]
  );
  const schedule: PlanSchedule = useMemo(
    () => buildPlanSchedule(plan, totalCents, Date.now()),
    [plan, totalCents]
  );
  const dueNowCents = amountDueNowCents(plan, totalCents);

  const goExpired = useCallback(() => {
    if (expiredRef.current) return;
    expiredRef.current = true;
    router.replace(`/payment/result?mode=expired&jobId=${encodeURIComponent(jobId)}` as any);
  }, [router, jobId]);

  const countdown = usePaymentCountdown(context?.expiresAtMs ?? null, goExpired);

  const creditsEnough = credits ? canPayWithCredits(credits.points, totalCents) : false;
  const balanceCents = credits ? creditPointsToCents(credits.points) : 0;

  // With a real payment-options response the BACKEND decides which plan may be
  // used; the fixture eligibility is only the demo route's fallback.
  const realSelectedPlan = realOptions
    ? buildPlanCards(realOptions).find((card) => card.method === selectedPlanMethod)
    : null;
  const planAvailability = realOptions
    ? realSelectedPlan?.available === true
    : eligibility
      ? planOption(eligibility, plan).available
      : true;
  const cardReady = selectedCardId !== null;
  const methodReady =
    method === null
      ? false
      : method === 'card'
        ? cardReady
        : method === 'credit_points'
          ? creditsEnough
          : method === 'bank_transfer'
            ? cards.length > 0
            : true;

  const canPay =
    !loading && !submitting && !countdown.expired && planAvailability && methodReady && totalCents > 0;

  const ctaLabel = useMemo(() => {
    if (plan === 'pay_later') return t('pay_confirm_later_cta');
    if (plan === 'instalments') {
      return t('pay_first_instalment_cta', { amount: formatEur(dueNowCents) });
    }
    return t('pay_pay_now_cta', { amount: formatEur(totalCents) });
  }, [plan, t, dueNowCents, totalCents]);

  const choosePlan = useCallback(
    (next: PaymentPlan) => {
      if (!eligibility) return;
      if (!planOption(eligibility, next).available) return;
      setPlan(next);
    },
    [eligibility]
  );

  const chooseMethod = useCallback(
    (next: PaymentMethodKind) => {
      if (next === 'credit_points' && !creditsEnough) return;
      if (next === 'bank_transfer' && cards.length === 0) return;
      setMethod(next);
    },
    [creditsEnough, cards.length]
  );

  const handlePay = useCallback(() => {
    if (submittingRef.current || !canPay) return;
    submittingRef.current = true;
    setSubmitting(true);
    const cardParam = method === 'card' || method === 'bank_transfer' ? selectedCardId ?? '' : '';
    const saveParam = staged && staged.id === selectedCardId && staged.save ? '1' : '0';
    router.push(
      `/payment/result?mode=processing&jobId=${encodeURIComponent(jobId)}&plan=${plan}&method=${
        method ?? 'card'
      }&cardId=${encodeURIComponent(cardParam)}&save=${saveParam}&amount=${totalCents}` as any
    );
  }, [canPay, method, selectedCardId, staged, router, jobId, plan, totalCents]);

  const handleMockChange = useCallback((patch: Partial<MockControls>) => {
    void payments.setMockControls(patch);
  }, []);

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <BackButton />
      <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
        {t('pay_title')}
      </Text>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (loading && !context) {
    return (
      <View style={[styles.root, { backgroundColor: c.background }]}>
        {header}
        <View style={styles.center}>
          {/* The payment flow never shows the rotating brand logo: three dots. */}
          <DotsLoader color={c.primary} />
        </View>
      </View>
    );
  }

  const savedCardRow = (card: SavedCard) => (
    <PayMethodRow
      key={card.id}
      // ONE shared renderer for every saved card (brand + last4 + expiry).
      label={describeCard({ brand: card.brand, last4: card.last4 })}
      maskedCard={{
        brand: card.brand,
        last4: card.last4,
        expiry: `${String(card.expiryMonth).padStart(2, '0')}/${String(card.expiryYear)}`,
      }}
      sublabel={`${t('pay_method_expires', {
        month: String(card.expiryMonth).padStart(2, '0'),
        year: String(card.expiryYear).slice(-2),
      })}${card.isDefault ? ` · ${t('pay_method_default')}` : ''}`}
      selected={method === 'card' && selectedCardId === card.id}
      onPress={() => {
        setMethod('card');
        setSelectedCardId(card.id);
      }}
    />
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {header}

      <View style={styles.bannerWrap}>
        <PayCountdownBanner
          label={countdown.label}
          expired={countdown.expired}
          urgent={countdown.urgent}
          note={t('pay_timer_note')}
        />
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={16}
      >
        {/* A) Job summary */}
        <Animated.View entering={FadeInDown.duration(220)}>
          {context ? <PayJobSummaryCard job={context.job} /> : null}
        </Animated.View>

        {/* B) Choose payment plan */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_plan_title')}</Text>
        {realOptions ? (
          <PaymentPlans
            options={realOptions}
            selected={selectedPlanMethod}
            onSelect={(method) => {
              if (method === 'PAY_LATER') setPlan('pay_later');
              else if (method === 'INSTALLMENTS') setPlan('instalments');
              else setPlan('pay_now');
            }}
          />
        ) : (
          <View style={styles.stack}>
            <PayPlanCard
              titleKey="pay_plan_pay_now"
              subtitleKey="pay_plan_pay_now_sub"
              selected={plan === 'pay_now'}
              available
              reasonKey={null}
              onPress={() => choosePlan('pay_now')}
            />
            <PayPlanCard
              titleKey="pay_plan_pay_later"
              subtitleKey="pay_plan_pay_later_sub"
              selected={plan === 'pay_later'}
              available={eligibility?.payLater.available ?? false}
              reasonKey={eligibility?.payLater.reasonKey ?? null}
              onPress={() => choosePlan('pay_later')}
            />
            <PayPlanCard
              titleKey="pay_plan_instalments"
              subtitleKey="pay_plan_instalments_sub"
              selected={plan === 'instalments'}
              available={eligibility?.instalments.available ?? false}
              reasonKey={eligibility?.instalments.reasonKey ?? null}
              onPress={() => choosePlan('instalments')}
            />
          </View>
        )}
        {numericJobId !== null &&
        (paymentOptions.status === 'unavailable' || paymentOptions.status === 'error') ? (
          <Text style={[styles.planNote, { color: c.mutedForeground }]}>
            {t('plans_not_available')}
          </Text>
        ) : null}
        <PayPlanSchedule plan={plan} schedule={schedule} />

        {/* C) Payment method */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_method_title')}</Text>
        <View style={styles.stack}>
          <Text style={[styles.groupLabel, { color: c.mutedForeground }]}>{t('pay_method_card')}</Text>

          {cards.map(savedCardRow)}

          {staged ? (
            <PayMethodRow
              label={describeCard({ brand: staged.brand, last4: staged.last4 })}
              maskedCard={{ brand: staged.brand, last4: staged.last4 }}
              sublabel={t('pay_method_new_card')}
              selected={method === 'card' && selectedCardId === staged.id}
              onPress={() => {
                setMethod('card');
                setSelectedCardId(staged.id);
              }}
              trailing={
                <TouchableOpacity
                  onPress={() => {
                    void payments.clearStagedCard(jobId).then(() => {
                      if (selectedCardId === staged.id) setSelectedCardId(null);
                    });
                  }}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Feather name="x" size={16} color={c.mutedForeground} />
                </TouchableOpacity>
              }
            />
          ) : null}

          <TouchableOpacity
            style={[styles.addCard, { borderColor: c.border, backgroundColor: c.card }]}
            onPress={() => router.push(`/payment/add-card?mode=pay&jobId=${encodeURIComponent(jobId)}` as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Feather name="plus" size={15} color={c.primary} />
            <Text style={[styles.addCardText, { color: c.primary }]}>{t('pay_method_add_card')}</Text>
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: c.border }]} />

          <PayMethodRow
            icon="smartphone"
            label={t('pay_method_google')}
            sublabel={t('pay_method_wallet_sub')}
            selected={method === 'google_pay'}
            onPress={() => chooseMethod('google_pay')}
          />
          {/* TODO (API): gate Apple Pay on iOS and Google Pay on Android via PLATFORM_GATING. */}
          <PayMethodRow
            icon="smartphone"
            label={t('pay_method_apple')}
            sublabel={t('pay_method_wallet_sub')}
            selected={method === 'apple_pay'}
            onPress={() => chooseMethod('apple_pay')}
          />
          <PayMethodRow
            icon="repeat"
            label={t('pay_method_bank')}
            sublabel={
              cards.length > 0
                ? `${t('pay_method_bank_note')} ${describeCard({ brand: cards[0].brand, last4: cards[0].last4 })}`
                : t('pay_method_bank_none')
            }
            selected={method === 'bank_transfer'}
            disabled={cards.length === 0}
            reason={cards.length === 0 ? t('pay_method_bank_none') : null}
            onPress={() => chooseMethod('bank_transfer')}
          />
          <PayMethodRow
            icon="award"
            label={t('pay_method_credits')}
            sublabel={t('pay_credits_balance', {
              points: credits?.points ?? 0,
              eur: (balanceCents / 100).toFixed(2),
            })}
            reason={t('pay_credits_insufficient')}
            selected={method === 'credit_points'}
            disabled={!creditsEnough}
            onPress={() => chooseMethod('credit_points')}
          />
        </View>

        {/* D) Order summary */}
        <Text style={[styles.sectionTitle, { color: c.text }]}>{t('pay_summary_title')}</Text>
        <PayOrderSummaryCard order={order} />

        {/* TEMPORARY test controls — remove at API integration */}
        {PAYMENT_MOCK_CONTROLS_ENABLED && controls ? (
          <PayTestControlsPanel
            controls={controls}
            onChange={handleMockChange}
            onOpenJob={() =>
              router.push(`/job/${encodeURIComponent(MOCK_PAYMENT_JOB_ID)}` as any)
            }
            onOpenProvider={() =>
              router.push(`/payment/provider?jobId=${encodeURIComponent(jobId)}` as any)
            }
            onReset={() => void payments.resetMockPayments()}
          />
        ) : null}
      </KeyboardAwareScrollViewCompat>

      {/* E) Sticky pay bar */}
      <View
        style={[
          styles.bar,
          {
            backgroundColor: c.card,
            borderTopColor: c.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View style={styles.barTotal}>
          <Text style={[styles.barTotalLabel, { color: c.mutedForeground }]}>
            {plan === 'pay_later' ? t('pay_sum_total') : t('pay_due_now')}
          </Text>
          <Text style={[styles.barTotalValue, { color: c.text }]}>
            {formatEur(plan === 'pay_later' ? totalCents : dueNowCents)}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.payButton, { backgroundColor: canPay ? c.primary : c.muted }]}
          onPress={handlePay}
          disabled={!canPay}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canPay, busy: submitting }}
        >
          {submitting ? (
            <ActivityIndicator size="small" color={c.primaryForeground} />
          ) : (
            <Feather name="lock" size={15} color={canPay ? c.primaryForeground : c.mutedForeground} />
          )}
          <Text
            style={[styles.payButtonText, { color: canPay ? c.primaryForeground : c.mutedForeground }]}
            numberOfLines={1}
          >
            {ctaLabel}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 8,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  headerSpacer: { width: 40 },
  bannerWrap: { paddingHorizontal: 16, paddingBottom: 8 },
  content: { paddingHorizontal: 16, paddingTop: 4, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginTop: 8 },
  stack: { gap: 8 },
  groupLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    borderStyle: 'dashed',
    paddingVertical: 11,
  },
  addCardText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  divider: { height: 1, marginVertical: 4 },
  bar: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  barTotal: { gap: 1 },
  barTotalLabel: { fontFamily: 'Manrope_400Regular', fontSize: 10.5 },
  barTotalValue: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  payButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  payButtonText: { fontFamily: 'Manrope_700Bold', fontSize: 14, flexShrink: 1 },
  planNote: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, marginTop: -2 },
});
