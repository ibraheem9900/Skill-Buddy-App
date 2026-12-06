import React, { useMemo, useState } from 'react';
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
import { useRole } from '@/context/RoleContext';
import { useAuth } from '@/context/AuthContext';
import { useCreditWallet, useProviderWallet } from '@/hooks/useWallet';
import { useClientProfile } from '@/hooks/useClientProfile';
import BackButton from '@/components/BackButton';
import PilotRouteGate from '@/components/PilotRouteGate';
import EmptyState from '@/components/EmptyState';
import { centsOf } from '@/lib/earnings';
import {
  creditRowsInCategory,
  providerCategoryTotal,
  providerRowsInCategory,
  rowJobId,
  signedEuro,
  type WalletRowLike,
} from '@/lib/walletCategories';
import { groupByTallinnWeek, payoutSummary } from '@/lib/payouts';
import { tallinnWeekStart } from '@/lib/tallinnWeek';
import { pointsToCents, signedPoints, sumPoints } from '@/lib/creditPoints';
import { formatEuro, localeFor } from '@/lib/pricePoints';

/**
 * Wallet — REAL data only, split into the segments the product asks for.
 *
 * PILOT  (GET /api/v1/wallet/provider): Overview · Credits · Deductions ·
 *        Refunds · Payouts. Only three transaction types exist
 *        (ESCROW_RELEASE, CANCELLATION_COMPENSATION, ADJUSTMENT), so Credits is
 *        real, Deductions and Refunds have no type to read and Payouts has no
 *        endpoint: those three show "Not available yet", never €0.00.
 * CLIENT (GET /api/v1/wallet/credits): Points · Due payments · Instalments ·
 *        Refunds. EARNED/REDEEMED/REFUND are real; cross-job dues and a
 *        per-job instalment list have no endpoint, so they stay honest notes.
 *
 * MONEY: every figure is summed in integer cents (lib/walletCategories,
 * lib/payouts). Weeks are Monday–Sunday in Europe/Tallinn.
 *
 * PAGING: the wallet endpoints take no limit/offset (verified in openapi.json),
 * so a list is windowed client-side — 20 real rows, then "show more". Nothing is
 * fetched twice and nothing is invented.
 */

const PAGE = 20;

type PilotTab = 'overview' | 'credits' | 'deductions' | 'refunds' | 'payouts';
type ClientTab = 'points' | 'dues' | 'instalments' | 'refunds';

const PILOT_TABS: { key: PilotTab; label: TranslationKey }[] = [
  { key: 'overview', label: 'pwallet_overview' },
  { key: 'credits', label: 'pwallet_credits' },
  { key: 'deductions', label: 'pwallet_deductions' },
  { key: 'refunds', label: 'pwallet_refunds' },
  { key: 'payouts', label: 'pwallet_payouts' },
];

const CLIENT_TABS: { key: ClientTab; label: TranslationKey }[] = [
  { key: 'points', label: 'cwallet_points' },
  { key: 'dues', label: 'cwallet_dues' },
  { key: 'instalments', label: 'cwallet_instalments' },
  { key: 'refunds', label: 'cwallet_refunds' },
];

/** A transaction row that renders the same way in every list. */
function Row({
  title,
  meta,
  amount,
  positive,
  tone,
}: {
  title: string;
  meta: string;
  amount: string;
  positive: boolean;
  tone: string;
}) {
  const { colors: c } = useTheme();
  return (
    <View style={[styles.txRow, { borderBottomColor: c.border }]}>
      <View style={[styles.txIcon, { backgroundColor: positive ? c.successLight : c.destructiveLight }]}>
        <Feather name={positive ? 'plus' : 'minus'} size={13} color={positive ? c.success : c.destructive} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.txTitle, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.txMeta, { color: c.mutedForeground }]}>{meta}</Text>
      </View>
      <Text style={[styles.txAmount, { color: tone }]}>{amount}</Text>
    </View>
  );
}

/** Shared header for a segment: title + optional total + note. */
function SegmentHeader({ title, total, note }: { title: string; total?: string; note?: string }) {
  const { colors: c } = useTheme();
  return (
    <View style={{ gap: 4, marginBottom: 10 }}>
      <View style={styles.segmentHeadRow}>
        <Text style={[styles.segmentTitle, { color: c.text }]}>{title}</Text>
        {total ? <Text style={[styles.segmentTotal, { color: c.text }]}>{total}</Text> : null}
      </View>
      {note ? <Text style={[styles.segmentNote, { color: c.mutedForeground }]}>{note}</Text> : null}
    </View>
  );
}

function WalletScreenInner() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  const { activeRole } = useRole();
  const { user } = useAuth();
  const isProvider = activeRole === 'PROVIDER';

  const providerWallet = useProviderWallet();
  const creditWallet = useCreditWallet();
  const clientStats = useClientProfile();

  const [pilotTab, setPilotTab] = useState<PilotTab>('overview');
  const [clientTab, setClientTab] = useState<ClientTab>('points');
  const [visible, setVisible] = useState(PAGE);

  React.useEffect(() => {
    if (!user) return;
    if (isProvider) void providerWallet.load();
    else {
      void creditWallet.load();
      void clientStats.load();
    }
    // Hooks are session-cached; switching roles does not re-fetch.
  }, [user, isProvider, providerWallet.load, creditWallet.load, clientStats.load]);

  React.useEffect(() => setVisible(PAGE), [pilotTab, clientTab]);

  const status = isProvider ? providerWallet.status : creditWallet.status;
  const loading = status === 'loading';
  const errored = status === 'error';

  const refresh = () => {
    if (isProvider) void providerWallet.refresh();
    else void creditWallet.refresh();
  };

  const providerRows = providerWallet.transactions as unknown as WalletRowLike[];
  const creditRows = creditWallet.transactions as unknown as WalletRowLike[];

  const weekStart = useMemo(() => tallinnWeekStart(Date.now()), []);
  const weekEnd = useMemo(() => weekStart + 7 * 86_400_000, []);

  const inThisWeek = (row: WalletRowLike) => {
    const ms = row.created_at ? Date.parse(row.created_at) : NaN;
    return Number.isFinite(ms) && ms >= weekStart && ms < weekEnd;
  };

  const payouts = useMemo(() => payoutSummary(providerWallet.wallet, providerRows), [providerWallet.wallet, providerRows]);
  const creditsRows = useMemo(() => providerRowsInCategory(providerRows, 'cancellation_credit'), [providerRows]);
  const creditsTotal = useMemo(
    () => providerCategoryTotal(creditsRows.filter(inThisWeek), 'cancellation_credit', true),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [creditsRows, weekStart]
  );
  const payoutGroups = useMemo(() => groupByTallinnWeek(providerRowsInCategory(providerRows, 'payout')), [providerRows]);

  const refundedPoints = useMemo(() => creditRowsInCategory(creditRows, 'refunded'), [creditRows]);
  const earnedPoints = useMemo(() => creditRowsInCategory(creditRows, 'earned'), [creditRows]);
  const redeemedPoints = useMemo(() => creditRowsInCategory(creditRows, 'redeemed'), [creditRows]);

  const tabs = isProvider ? PILOT_TABS : CLIENT_TABS;
  const activeTab = isProvider ? pilotTab : clientTab;

  const selectTab = (key: string) => {
    if (isProvider) setPilotTab(key as PilotTab);
    else setClientTab(key as ClientTab);
  };

  const windowed = <T,>(rows: T[]): T[] => rows.slice(0, visible);

  const showMoreButton = (count: number) =>
    count > visible ? (
      <TouchableOpacity
        style={[styles.more, { borderColor: c.border }]}
        onPress={() => setVisible((value) => value + PAGE)}
        accessibilityRole="button"
      >
        <Text style={[styles.moreText, { color: c.primary }]}>{t('p3_total')} ({count})</Text>
      </TouchableOpacity>
    ) : null;

  const emptyOrUnavailable = (available: boolean, note: string) =>
    available ? (
      <EmptyState icon="inbox" title={t('p3_no_records')} subtitle={note} />
    ) : (
      <View style={[styles.unavailable, { backgroundColor: c.muted, borderColor: c.border }]}>
        <Feather name="info" size={15} color={c.mutedForeground} />
        <Text style={[styles.unavailableText, { color: c.text }]}>{t('p3_not_available')}</Text>
        <Text style={[styles.segmentNote, { color: c.mutedForeground }]}>{note}</Text>
      </View>
    );

  /* ── provider segments ─────────────────────────────────────────────────── */

  const overview = (
    <View style={{ gap: 14 }}>
      <View style={[styles.hero, { backgroundColor: c.heroCard }]}>
        <Text style={styles.heroLabel}>{t('wallet_earnings')}</Text>
        {loading ? (
          <ActivityIndicator color="#FFF" style={{ marginVertical: 12 }} />
        ) : (
          <Text style={styles.heroValue}>{signedEuro(payouts.balanceCents ?? centsOf(providerWallet.balance))}</Text>
        )}
        <View style={styles.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroSub}>{t('pwallet_available')}</Text>
            <Text style={styles.heroSubValue}>{signedEuro(payouts.availableCents)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroSub}>{t('pwallet_on_hold')}</Text>
            <Text style={styles.heroSubValue}>{signedEuro(payouts.pendingCents)}</Text>
          </View>
        </View>
      </View>

      <SegmentHeader title={t('pwallet_recent')} />
      {providerRows.length === 0 && !loading ? (
        <EmptyState icon="credit-card" title={t('p3_no_records')} subtitle={t('wallet_no_transactions_sub')} />
      ) : (
        windowed(providerRows).map((row) => {
          const cents = centsOf(row.amount);
          return (
            <Row
              key={String(row.id)}
              title={row.description || String(row.transaction_type ?? '')}
              meta={row.created_at ? new Date(row.created_at).toLocaleDateString() : ''}
              amount={signedEuro(cents)}
              positive={(cents ?? 0) >= 0}
              tone={(cents ?? 0) >= 0 ? c.success : c.destructive}
            />
          );
        })
      )}
      {showMoreButton(providerRows.length)}
    </View>
  );

  const credits = (
    <View>
      <SegmentHeader
        title={t('pwallet_credits_title')}
        total={creditsTotal.cents === null ? undefined : signedEuro(creditsTotal.cents)}
        note={t('pwallet_credits_note')}
      />
      {creditsRows.length === 0 ? (
        emptyOrUnavailable(true, t('wallet_no_transactions_sub'))
      ) : (
        windowed(creditsRows).map((row) => {
          const cents = centsOf(row.amount);
          const jobId = rowJobId(row);
          return (
            <Row
              key={String(row.id)}
              title={row.description || t('pwallet_credits')}
              meta={[
                row.created_at ? new Date(row.created_at).toLocaleDateString() : '',
                jobId !== null ? t('p3_job_ref', { id: jobId }) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={signedEuro(cents)}
              positive={(cents ?? 0) >= 0}
              tone={(cents ?? 0) >= 0 ? c.success : c.destructive}
            />
          );
        })
      )}
      {showMoreButton(creditsRows.length)}
    </View>
  );

  const pilotDeductions = (
    <View>
      <SegmentHeader title={t('pwallet_deductions_title')} note={t('pwallet_deductions_note')} />
      {emptyOrUnavailable(false, t('pwallet_deductions_note'))}
    </View>
  );

  const pilotRefunds = (
    <View>
      <SegmentHeader title={t('pwallet_refunds_title')} note={t('pwallet_refunds_note')} />
      {emptyOrUnavailable(false, t('pwallet_refunds_note'))}
    </View>
  );

  const payoutsSegment = (
    <View>
      <SegmentHeader
        title={t('pwallet_payouts_title')}
        total={payouts.completedCents === null ? undefined : signedEuro(payouts.completedCents)}
        note={t('pwallet_payouts_note')}
      />
      {payoutGroups.length === 0 ? (
        emptyOrUnavailable(false, t('pwallet_payouts_note'))
      ) : (
        payoutGroups.map((group) => (
          <View key={group.weekKey} style={[styles.weekGroup, { borderColor: c.border }]}>
            <Text style={[styles.weekTitle, { color: c.text }]}>
              {t('p3_this_week')} · {group.weekKey}
            </Text>
            <Text style={[styles.segmentTotal, { color: c.text }]}>{signedEuro(group.totalCents)}</Text>
          </View>
        ))
      )}
    </View>
  );

  /* ── client segments ───────────────────────────────────────────────────── */

  const pointsSegment = (
    <View>
      <SegmentHeader
        title={t('cwallet_points')}
        total={String(creditWallet.balance)}
        note={t('credit_earn_note')}
      />
      {[
        { key: 'earned', rows: earnedPoints, label: t('cwallet_earned'), positive: true },
        { key: 'redeemed', rows: redeemedPoints, label: t('cwallet_redeemed'), positive: false },
        { key: 'refunded', rows: refundedPoints, label: t('cwallet_refunded'), positive: true },
      ].map((group) => (
        <View key={group.key} style={{ marginBottom: 12 }}>
          <Text style={[styles.groupTitle, { color: c.mutedForeground }]}>
            {group.label} · {signedPoints(sumPoints(group.rows))}
          </Text>
          {group.rows.length === 0 ? (
            <Text style={[styles.segmentNote, { color: c.mutedForeground }]}>{t('p3_no_records')}</Text>
          ) : (
            windowed(group.rows).map((row) => {
              const points = typeof row.points === 'number' ? row.points : null;
              const eur = pointsToCents(points);
              const jobId = rowJobId(row);
              return (
                <Row
                  key={`${group.key}-${String(row.id)}`}
                  title={row.description || group.label}
                  meta={[
                    row.created_at ? new Date(row.created_at).toLocaleDateString() : '',
                    jobId !== null ? t('p3_job_ref', { id: jobId }) : '',
                    eur === null ? '' : t('cwallet_points_eur', { eur: formatEuro(eur, localeFor(language)) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  amount={signedPoints(points)}
                  positive={group.positive}
                  tone={group.positive ? c.success : c.destructive}
                />
              );
            })
          )}
        </View>
      ))}
    </View>
  );

  const duesSegment = (
    <View>
      <SegmentHeader title={t('cwallet_dues')} note={t('cwallet_dues_na')} />
      {emptyOrUnavailable(false, t('cwallet_dues_na'))}
    </View>
  );

  const instalmentsSegment = (
    <View>
      <SegmentHeader title={t('cwallet_instalments')} note={t('cwallet_instalments_note')} />
      {emptyOrUnavailable(false, t('cwallet_instalments_na'))}
    </View>
  );

  const clientRefunds = (
    <View>
      <SegmentHeader title={t('cwallet_refunds')} note={t('cwallet_refunds_na')} />
      {refundedPoints.length === 0 ? (
        emptyOrUnavailable(false, t('cwallet_refunds_na'))
      ) : (
        windowed(refundedPoints).map((row) => (
          <Row
            key={String(row.id)}
            title={row.description || t('cwallet_refunded')}
            meta={row.created_at ? new Date(row.created_at).toLocaleDateString() : ''}
            amount={signedPoints(typeof row.points === 'number' ? row.points : null)}
            positive
            tone={c.success}
          />
        ))
      )}
      {showMoreButton(refundedPoints.length)}
    </View>
  );

  const body = isProvider
    ? pilotTab === 'overview'
      ? overview
      : pilotTab === 'credits'
        ? credits
        : pilotTab === 'deductions'
          ? pilotDeductions
          : pilotTab === 'refunds'
            ? pilotRefunds
            : payoutsSegment
    : clientTab === 'points'
      ? pointsSegment
      : clientTab === 'dues'
        ? duesSegment
        : clientTab === 'instalments'
          ? instalmentsSegment
          : clientRefunds;

  return (
    <View style={[styles.root, { backgroundColor: 'transparent', paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>
          {isProvider ? t('wallet_earnings') : t('wallet_payments')}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        style={{ flexGrow: 0 }}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => selectTab(tab.key)}
              style={[
                styles.tab,
                { borderColor: active ? c.primary : c.border, backgroundColor: active ? c.primaryLight : c.card },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabText, { color: active ? c.primary : c.mutedForeground }]}>{t(tab.label)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, paddingTop: 6 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />
        }
      >
        {errored ? (
          <View style={[styles.unavailable, { backgroundColor: c.muted, borderColor: c.destructive }]}>
            <Feather name="alert-circle" size={15} color={c.destructive} />
            <Text style={[styles.unavailableText, { color: c.destructive }]}>{t('p3_load_error')}</Text>
            <TouchableOpacity onPress={refresh} accessibilityRole="button">
              <Text style={[styles.moreText, { color: c.primary }]}>{t('p3_retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {loading && providerRows.length === 0 && creditRows.length === 0 ? (
          <ActivityIndicator color={c.primary} style={{ marginTop: 28 }} />
        ) : (
          body
        )}
      </ScrollView>
    </View>
  );
}

/** Dual-role: only the PILOT wallet is guarded; the client wallet stays open. */
export default function WalletScreen() {
  const { activeRole } = useRole();
  return (
    <PilotRouteGate enabled={activeRole === 'PROVIDER'}>
      <WalletScreenInner />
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
  tabs: { gap: 8, paddingHorizontal: 20, paddingVertical: 12 },
  tab: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7 },
  tabText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  hero: { borderRadius: 20, padding: 22 },
  heroLabel: { fontFamily: 'Manrope_500Medium', fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroValue: { fontFamily: 'Manrope_700Bold', fontSize: 34, color: '#FFF', marginTop: 4, marginBottom: 12 },
  heroRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', paddingTop: 12, gap: 12 },
  heroSub: { fontFamily: 'Manrope_400Regular', fontSize: 11, color: 'rgba(255,255,255,0.85)' },
  heroSubValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, color: '#FFF', marginTop: 2 },
  segmentHeadRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  segmentTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, flex: 1 },
  segmentTotal: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  segmentNote: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, lineHeight: 17 },
  groupTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  txIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  txMeta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  txAmount: { fontFamily: 'Manrope_700Bold', fontSize: 13.5 },
  unavailable: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8, borderWidth: 1, borderRadius: 12, padding: 14 },
  unavailableText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  more: { borderWidth: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', marginTop: 12 },
  moreText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
  weekGroup: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  weekTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
});
