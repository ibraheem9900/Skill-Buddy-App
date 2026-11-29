/**
 * Earnings overview — opened from Profile → "Weekly Payout" (Pilot mode).
 *
 * WHAT THE LIVE API ACTUALLY HAS (Swagger: Wallets)
 *   GET /api/v1/wallet/provider → { wallet: { balance, available_balance,
 *   held_balance }, transactions: [{ transaction_type: ESCROW_RELEASE |
 *   CANCELLATION_COMPENSATION | ADJUSTMENT, amount, balance_after,
 *   description, available_at, created_at }] }
 *
 * WHAT IT DOES NOT HAVE: a per-period aggregate, a commission/VAT rule, a
 * penalty type or a refund type. lib/earnings therefore computes ONLY what the
 * transaction types make unambiguous for the selected week:
 *   total earnings        Σ ESCROW_RELEASE
 *   cancellation credits  Σ CANCELLATION_COMPENSATION
 * and renders "Not available yet" (never €0.00) for penalty deductions,
 * refunds, platform commission and VAT.
 *
 * NO percentages and no estimated VAT are calculated anywhere in the app: the
 * Dev Modules example is arithmetically inconsistent, so that formula belongs
 * to the backend (docs/backend-handover-all.md §7).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useProviderWallet } from '@/hooks/useWallet';
import BackButton from '@/components/BackButton';
import PilotRouteGate from '@/components/PilotRouteGate';
import EmptyState from '@/components/EmptyState';
import {
  buildEarningsSummary,
  centsOf,
  formatEarnings,
  transactionsInWeek,
  weekLabel,
} from '@/lib/earnings';
import { payoutSummary } from '@/lib/payouts';
import { signedEuro } from '@/lib/walletCategories';
import { formatEuro, localeFor } from '@/lib/pricePoints';
import {
  canGoToNextTallinnWeek,
  shiftTallinnWeek,
  tallinnWeekStart,
} from '@/lib/tallinnWeek';
import type { ProviderWalletTransactionType } from '@/types';

const TX_LABEL: Record<ProviderWalletTransactionType, TranslationKey> = {
  ESCROW_RELEASE: 'earnings_tx_escrow',
  CANCELLATION_COMPENSATION: 'earnings_tx_compensation',
  ADJUSTMENT: 'earnings_tx_adjustment',
};

const FIGURE_LABEL: Record<string, TranslationKey> = {
  total_earnings: 'earnings_total',
  cancellation_credits: 'earnings_cancellation',
  penalty_deductions: 'earnings_penalties',
  refunds: 'earnings_refunds',
  platform_commission: 'earnings_commission',
  vat: 'earnings_vat',
};

/** Money from the API (euros) through the ONE formatter, two decimals kept. */
function money(value: string | number | null | undefined, language: string): string {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? formatEuro(Math.round(n * 100), localeFor(language)) : formatEuro(0, localeFor(language));
}

function EarningsScreenInner() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const wallet = useProviderWallet();

  const now = Date.now();
  // Weeks are Monday–Sunday in Europe/Tallinn (the payout calendar), not the
  // device's timezone.
  const [weekStart, setWeekStart] = useState(() => tallinnWeekStart(now));

  useEffect(() => {
    if (user) void wallet.load();
  }, [user, wallet.load]);

  const refresh = useCallback(() => {
    void wallet.refresh();
  }, [wallet]);

  const available = wallet.wallet?.available_balance;
  const held = wallet.wallet?.held_balance;
  const payout = useMemo(() => payoutSummary(wallet.wallet, wallet.transactions), [wallet.wallet, wallet.transactions]);

  const summary = useMemo(
    () => buildEarningsSummary(wallet.transactions, weekStart),
    [wallet.transactions, weekStart]
  );
  const weekTransactions = useMemo(
    () => transactionsInWeek(wallet.transactions, weekStart),
    [wallet.transactions, weekStart]
  );
  const label = weekLabel(weekStart, language, now);

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('earnings_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, gap: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />
        }
      >
        <View style={[styles.hero, { backgroundColor: c.heroCard }]}>
          <Text style={styles.heroLabel}>{t('earnings_balance')}</Text>
          {wallet.status === 'loading' ? (
            <ActivityIndicator color="#FFF" style={{ marginVertical: 10 }} />
          ) : (
            <Text style={styles.heroValue}>{money(wallet.balance, language)}</Text>
          )}
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroSub}>{t('earnings_available')}</Text>
              <Text style={styles.heroSubValue}>{available ? money(available, language) : '—'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroSub}>{t('earnings_held')}</Text>
              <Text style={styles.heroSubValue}>{held ? money(held, language) : '—'}</Text>
            </View>
          </View>
        </View>

        {/* Part 3 — the three earning cards. Each is REAL or honestly absent:
            pending = wallet.held_balance; completed payouts and the payout
            schedule have no type/endpoint yet. */}
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.figureLabel, { color: c.mutedForeground }]}>{t('earnings_pending')}</Text>
          <Text style={[styles.cardValue, { color: payout.pendingCents === null ? c.mutedForeground : c.text }]}>
            {payout.pendingCents === null ? t('earnings_not_available') : signedEuro(payout.pendingCents)}
          </Text>
          <Text style={[styles.note, { color: c.mutedForeground }]}>{t('earnings_pending_note')}</Text>
          <Text style={[styles.note, { color: c.mutedForeground }]}>{t('earnings_pending_jobs_na')}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.figureLabel, { color: c.mutedForeground }]}>{t('earnings_completed')}</Text>
          <Text style={[styles.cardValue, { color: payout.completedCents === null ? c.mutedForeground : c.text }]}>
            {payout.completedCents === null ? t('earnings_not_available') : signedEuro(payout.completedCents)}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.figureLabel, { color: c.mutedForeground }]}>{t('earnings_schedule')}</Text>
          <Text style={[styles.cardValue, { color: c.mutedForeground }]}>{t('earnings_not_available')}</Text>
          <Text style={[styles.note, { color: c.mutedForeground }]}>{t('earnings_schedule_na')}</Text>
        </View>

        {/* Week navigator: the real week the figures below describe. */}
        <View style={[styles.weekRow, { backgroundColor: c.card, borderColor: c.border }]}>
          <TouchableOpacity
            onPress={() => setWeekStart((value) => shiftTallinnWeek(value, -1))}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('earnings_week_prev')}
          >
            <Feather name="chevron-left" size={18} color={c.primary} />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={[styles.weekLabel, { color: c.text }]}>{label}</Text>
            <Text style={[styles.weekHint, { color: c.mutedForeground }]}>
              {weekStart === tallinnWeekStart(now) ? t('earnings_week_this') : t('earnings_week_period')}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              if (canGoToNextTallinnWeek(weekStart, now)) setWeekStart((value) => shiftTallinnWeek(value, 1));
            }}
            hitSlop={10}
            disabled={!canGoToNextTallinnWeek(weekStart, now)}
            accessibilityRole="button"
            accessibilityLabel={t('earnings_week_next')}
          >
            <Feather
              name="chevron-right"
              size={18}
              color={canGoToNextTallinnWeek(weekStart, now) ? c.primary : c.mutedForeground}
            />
          </TouchableOpacity>
        </View>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.cardTitle, { color: c.text }]}>{t('earnings_period_title')}</Text>

          {summary.figures.map((figure) => {
            const known = figure.cents !== null;
            return (
              <View key={figure.key} style={[styles.figureRow, { borderTopColor: c.border }]}>
                <Text style={[styles.figureLabel, { color: c.mutedForeground }]}>
                  {t(FIGURE_LABEL[figure.key])}
                </Text>
                <Text
                  style={[
                    styles.figureValue,
                    { color: known ? c.text : c.mutedForeground },
                  ]}
                >
                  {known ? formatEarnings(figure.cents) : t('earnings_not_available')}
                </Text>
              </View>
            );
          })}

          <Text style={[styles.note, { color: c.mutedForeground }]}>
            {t('earnings_basis_note')}
          </Text>
          <Text style={[styles.note, { color: c.mutedForeground }]}>
            {t('earnings_vat_note')}
          </Text>
        </View>

        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>
          {t('earnings_activity')}
        </Text>

        {wallet.status === 'error' ? (
          <Text style={[styles.cardBody, { color: c.destructive }]}>
            {t('earnings_load_error')}
          </Text>
        ) : null}

        {weekTransactions.length === 0 && wallet.status !== 'loading' ? (
          <EmptyState
            icon="credit-card"
            title={t('earnings_empty')}
            subtitle={t('earnings_empty_sub')}
          />
        ) : (
          weekTransactions.map((tx) => {
            const amount = Number(tx.amount ?? 0);
            const positive = amount >= 0;
            const type = tx.transaction_type as ProviderWalletTransactionType;
            return (
              <View
                key={String(tx.id)}
                style={[styles.txRow, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <View
                  style={[
                    styles.txIcon,
                    { backgroundColor: positive ? c.successLight : c.destructiveLight },
                  ]}
                >
                  <Feather
                    name={positive ? 'arrow-down-left' : 'arrow-up-right'}
                    size={14}
                    color={positive ? c.success : c.destructive}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.txTitle, { color: c.text }]}>
                    {tx.description || (TX_LABEL[type] ? t(TX_LABEL[type]) : t('earnings_tx_other'))}
                  </Text>
                  <Text style={[styles.txMeta, { color: c.mutedForeground }]}>
                    {tx.created_at ? new Date(tx.created_at).toLocaleDateString() : ''}
                  </Text>
                </View>
                <Text style={[styles.txAmount, { color: positive ? c.success : c.destructive }]}>
                  {positive ? '+' : ''}
                  {money(tx.amount, language)}
                </Text>
              </View>
            );
          })
        )}

        <Text style={[styles.note, { color: c.mutedForeground }]}>
          {t('earnings_weekly_note')}
        </Text>
      </ScrollView>
    </View>
  );
}

/** Pilot-only: a client-role deep link is redirected by the guard. */
export default function EarningsScreen() {
  return (
    <PilotRouteGate>
      <EarningsScreenInner />
    </PilotRouteGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  hero: { borderRadius: 20, padding: 22 },
  heroLabel: { fontFamily: 'Manrope_500Medium', fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { fontFamily: 'Manrope_700Bold', fontSize: 34, color: '#FFF', marginTop: 4, marginBottom: 12 },
  heroRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
    paddingTop: 12,
    gap: 12,
  },
  heroSub: { fontFamily: 'Manrope_400Regular', fontSize: 11, color: 'rgba(255,255,255,0.85)' },
  heroSubValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, color: '#FFF', marginTop: 2 },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  weekLabel: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  weekHint: { fontFamily: 'Manrope_400Regular', fontSize: 10.5, marginTop: 1 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  cardTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  cardBody: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  cardValue: { fontFamily: 'Manrope_700Bold', fontSize: 22, marginTop: 4 },
  figureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    paddingVertical: 10,
    marginTop: 4,
  },
  figureLabel: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, flex: 1 },
  figureValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, textAlign: 'right' },
  note: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, marginTop: 10 },
  sectionTitle: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: 6,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  txIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  txMeta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  txAmount: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
});
