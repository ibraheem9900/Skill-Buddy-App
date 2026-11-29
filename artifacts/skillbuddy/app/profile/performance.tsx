import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import PilotRouteGate from '@/components/PilotRouteGate';
import useProviderProfile from '@/hooks/useProviderProfile';
import useProviderDashboard from '@/hooks/useProviderDashboard';
import {
  PERFORMANCE_PERIODS,
  buildMetricTiles,
  type PerformancePeriod,
} from '@/lib/performanceMetrics';

/**
 * Item 14b — pilot performance.
 *
 * Units are documented in lib/performanceMetrics.ts. Metrics the API cannot
 * compute yet (on-time arrival, cancellation rate) are shown as "—"; the period
 * selector changes income only until the backend accepts a period parameter.
 */
function PerformanceScreenInner() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const profile = useProviderProfile();
  const dashboard = useProviderDashboard();
  const [period, setPeriod] = useState<PerformancePeriod>('month');

  useEffect(() => {
    void profile.load();
    void dashboard.load();
  }, [profile.load, dashboard.load]);

  const source = useMemo(
    () => ({
      star_rating: profile.profile?.star_rating ?? null,
      total_reviews: profile.profile?.total_reviews ?? null,
      total_jobs_completed: profile.profile?.total_jobs_completed ?? dashboard.summary?.total_jobs_completed ?? null,
      acceptance_rate: profile.profile?.acceptance_rate ?? null,
      response_time_avg: profile.profile?.response_time_avg ?? null,
      credibility_score: profile.profile?.credibility_score ?? null,
      badge_count: profile.profile?.badge_count ?? null,
      badge_tier: (profile.profile as any)?.badge_tier ?? null,
      monthly_income_cents: dashboard.summary?.monthly_income_cents ?? null,
      on_time_rate: null,
      cancellation_rate: null,
    }),
    [dashboard.summary, profile.profile]
  );

  const tiles = buildMetricTiles(source, period);
  const loading = profile.status === 'loading' || dashboard.status === 'loading';

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('perf_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={styles.periods}>
          {PERFORMANCE_PERIODS.map((value) => {
            const active = period === value;
            return (
              <TouchableOpacity
                key={value}
                onPress={() => setPeriod(value)}
                style={[styles.period, { borderColor: active ? c.primary : c.border, backgroundColor: active ? c.primary : c.card }]}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.periodText, { color: active ? c.primaryForeground : c.text }]}>
                  {t(`perf_period_${value}` as any)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.grid}>
            {Array.from({ length: 6 }).map((_, index) => (
              <View key={index} style={[styles.tile, styles.skeleton, { backgroundColor: c.muted }]} />
            ))}
          </View>
        ) : (
          <View style={styles.grid}>
            {tiles.map((tile) => (
              <View key={tile.key} style={[styles.tile, { backgroundColor: c.card, borderColor: c.border }]}>
                <Text style={[styles.value, { color: tile.available ? c.primary : c.mutedForeground }]}>
                  {tile.available ? tile.value : '—'}
                </Text>
                <Text style={[styles.label, { color: c.mutedForeground }]}>{t(tile.labelKey as any)}</Text>
              </View>
            ))}
          </View>
        )}

        <TouchableOpacity
          style={[styles.reputationLink, { borderColor: c.border, backgroundColor: c.card }]}
          onPress={() => router.back()}
        >
          <Feather name="award" size={18} color={c.primary} />
          <Text style={[styles.reputationText, { color: c.text }]}>{t('perf_see_reputation')}</Text>
          <Feather name="chevron-right" size={18} color={c.border} />
        </TouchableOpacity>

        <Text style={[styles.footnote, { color: c.mutedForeground }]}>{t('perf_footnote')}</Text>
      </ScrollView>
    </View>
  );
}

/** Pilot-only: a client-role deep link is redirected by the guard. */
export default function PerformanceScreen() {
  return (
    <PilotRouteGate>
      <PerformanceScreenInner />
    </PilotRouteGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 18 },
  periods: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  period: { flex: 1, borderWidth: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center' },
  periodText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 84, justifyContent: 'center' },
  skeleton: { borderWidth: 0 },
  value: { fontFamily: 'Manrope_700Bold', fontSize: 20 },
  label: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 4, lineHeight: 15 },
  reputationLink: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 18 },
  reputationText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 13 },
  footnote: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 17, marginTop: 16 },
});
