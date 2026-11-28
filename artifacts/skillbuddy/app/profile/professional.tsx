import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { DocumentsSection } from './documents';
import CertificationsScreen from './certifications';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { htmlToPlainText } from '@/lib/htmlText';
import { useRole } from '@/context/RoleContext';
import BackButton from '@/components/BackButton';
import EmptyState from '@/components/EmptyState';
import { authApi } from '@/services/api';
import useProviderProfile, { formatHourlyRate } from '@/hooks/useProviderProfile';
import useProviderDashboard from '@/hooks/useProviderDashboard';
import useProviderStatusHistory from '@/hooks/useProviderStatusHistory';
import useClientProfile, { formatAmountSpent } from '@/hooks/useClientProfile';
import useProviderSkills from '@/hooks/useProviderSkills';
import { countActiveSkills, sortSkills } from '@/lib/providerSkills';
import type { TranslationKey } from '@/context/LanguageContext';

/**
 * Professional info screen.
 * - CLIENT branch: unchanged (mock client stats — no endpoint in this task).
 * - PROVIDER branch: live GET /api/v1/providers/profile via useProviderProfile
 *   (fetched once per session on entry; refresh button for manual reload).
 *   The availability card edits `is_available` via
 *   authApi.updateProviderAvailability; the Activity Overview card reads
 *   GET /providers/dashboard and the status log reads
 *   GET /providers/status-history.
 *   Known mock leftovers in the ready state, flagged for follow-up tasks:
 *   primary/secondary skills and the job-history list (no endpoints yet).
 */

/**
 * The availability card edits the profile's `is_available` boolean — nothing else.
 *
 * WHY THIS REPLACED THE OLD STATUS-POSTING EDITOR (verified live against the
 * deployed backend): that editor POSTed the web app's lowercase vocabulary —
 * 'active' / 'on_leave' / 'unavailable' — to POST /api/v1/providers/status, and
 * the endpoint accepts NONE of them. Twelve probed values came back
 * `400 {"detail":"Invalid provider status."}`; the only two it takes are the
 * approval states APPROVED and SUSPENDED, and it logs an approval-state history
 * rather than availability. So that editor could never succeed, and it was
 * editing the wrong field: availability is `is_available`, which
 * PATCH /providers/profile does accept.
 *
 * ACTIVATION IS DELIBERATELY NOT EDITABLE HERE. Bidding is gated on the separate
 * `is_active` flag — POST /jobs/{job_id}/bids answers a provider whose profile
 * has is_active=false with `403 {"detail":"Only approved, active providers can
 * bid on jobs."}` (verified live) — so this screen never sends `is_active`.
 * Activation/verification is a backend/admin decision; the bid screen reports
 * the refusal rather than working around it.
 */
const AVAILABILITY_OPTIONS = ['available', 'unavailable'] as const;

type AvailabilityOption = (typeof AVAILABILITY_OPTIONS)[number];

/** Chip copy per option — reuses the profile's existing availability strings. */
const AVAILABILITY_LABEL_KEYS: Record<AvailabilityOption, TranslationKey> = {
  available: 'prov_available',
  unavailable: 'prov_unavailable',
};

/**
 * Provider job-history rows.
 *
 * NO endpoint lists a provider's past jobs with client names/ratings
 * (GET /jobs is the user's own job list and carries no client identity), so
 * the list is honestly empty until such an endpoint ships — the previous
 * fixture (3 hand-written rows) was removed with the mock data.
 */
const JOB_HISTORY: { id: string; clientName: string; category: string; date: string; ratingGiven: number }[] = [];

/** Dot color per status value (matches the web app's vocabulary). */
function statusDotColor(s: string, c: { success: string; warning: string; destructive: string }): string {
  if (s === 'active') return c.success;
  if (s === 'on_leave') return c.warning;
  return c.destructive; // unavailable / unknown
}

export default function ProfessionalInfoScreen() {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { activeRole } = useRole();
  const isProvider = activeRole === 'PROVIDER';
  /**
   * P3-A — Documents and Certifications are TABS INSIDE this screen now.
   * Nothing was re-implemented: the Documents tab renders the same
   * DocumentsSection the Documents screen renders, and the Certifications tab
   * renders the same Certifications screen in its `embedded` mode, so the data,
   * the uploads and the delete flow are identical.
   *
   * `?tab=documents` / `?tab=certifications` keeps the OLD routes working (see
   * app/profile/documents.tsx and app/profile/certifications.tsx, which redirect
   * here).
   */
  const [tab, setTab] = useState<'profile' | 'documents' | 'certifications'>('profile');
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (tabParam === 'documents' || tabParam === 'certifications' || tabParam === 'profile') {
      setTab(tabParam);
    }
  }, [tabParam]);
  const TABS: { key: 'profile' | 'documents' | 'certifications'; label: string }[] = [
    { key: 'profile', label: t('prof_title') },
    { key: 'documents', label: t('profile_documents') },
    { key: 'certifications', label: t('cert_title') },
  ];
  const { status, profile, errorMessage, load, refresh, seedProfile, seedCurrentStatus } = useProviderProfile();
  // Real client stats for the CLIENT branch (GET /clients/profile).
  const clientStats = useClientProfile();

  useEffect(() => {
    if (!isProvider) void clientStats.load();
  }, [isProvider, clientStats.load]);
  // GET /providers/status-current — synced into the profile cache on entry.
  // 'notset' = provider has no status yet (404-style, undocumented shape).
  const [statusSync, setStatusSync] = useState<'idle' | 'loading' | 'synced' | 'notset' | 'error'>('idle');
  // READ-ONLY summary (GET /providers/dashboard) — separate hook/cache from
  // the profile; never merged into it, never used to pre-fill the edit form.
  const { status: dashStatus, summary: dashSummary, load: loadDashboard, refresh: refreshDashboard } = useProviderDashboard();
  // Status change log (GET /providers/status-history) — separate cache.
  const { state: histState, entries: histEntries, errorMessage: histError, load: loadHistory, refresh: refreshHistory } = useProviderStatusHistory();
  // The provider's own skills (GET /providers/me/skills) — read-only here; the
  // provider's own skills screen (/profile/skills) is where they are managed.
  const {
    status: skillsStatus,
    skills: mySkills,
    load: loadSkills,
    refresh: refreshSkills,
  } = useProviderSkills();
  // Read once on entry (module cache after that) — the same list the provider's
  // own skills screen manages, so the two can never disagree.
  useEffect(() => {
    if (isProvider) void loadSkills();
  }, [isProvider, loadSkills]);
  const router = useRouter();
  // ── Availability editor state (PATCH /providers/profile) ──
  const [statusEditorOpen, setStatusEditorOpen] = useState(false);
  const [statusValue, setStatusValue] = useState<AvailabilityOption | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);

  // The approval-state head (GET /providers/status-current) — read-only here.
  // It is no longer what the editor writes; availability is is_available.
  const currentStatus = profile?.current_status?.status ?? null;

  const openStatusEditor = () => {
    setStatusValue(profile ? (profile.is_available ? 'available' : 'unavailable') : null);
    setStatusEditorOpen(true);
  };

  /**
   * PATCH /api/v1/providers/profile { is_available } — availability only.
   *
   * On 200 the response IS the whole profile, so it replaces the cached copy
   * (server truth, never an optimistic guess) and the read-only dashboard card
   * is refreshed so its is_available snapshot falls in line. The body carries
   * `is_available` ONLY, never `is_active`: activation is the backend's
   * decision, and bidding is gated on it. 422 detail[] logged + surfaced; any
   * other rejection is reported generically rather than guessed at.
   */
  const handleStatusSave = async () => {
    if (!statusValue || statusSaving || !profile) return;
    setStatusSaving(true);
    try {
      const { data } = await authApi.updateProviderAvailability(statusValue === 'available');
      seedProfile(data);
      setStatusEditorOpen(false);
      setStatusValue(null);
      Alert.alert(t('ps_title'), t('ps_success'));
      void refreshDashboard();
    } catch (err: any) {
      if (err?.response?.status === 422) {
        console.warn('[providers/profile] 422 detail:', err.response.data?.detail);
        Alert.alert(t('ps_title'), t('ps_err_invalid'));
      } else if (err?.response) {
        Alert.alert(t('ps_title'), t('ps_err_generic'));
      } else {
        Alert.alert(t('ps_title'), t('ps_err_network'));
      }
    } finally {
      setStatusSaving(false);
    }
  };

  useEffect(() => {
    if (isProvider) void load();
  }, [isProvider, load]);

  // Summary fetched once per session on dashboard entry (no per-render
  // refetches); manual refresh via the card's button or the screen refresh.
  useEffect(() => {
    if (isProvider) void loadDashboard();
  }, [isProvider, loadDashboard]);

  // History fetched once per session on dashboard entry (no per-render
  // refetches); refreshed manually and after a successful status change.
  useEffect(() => {
    if (isProvider) void loadHistory();
  }, [isProvider, loadHistory]);

  // Current-status sync (GET /providers/status-current): one fetch per
  // dashboard entry, seeded into the shared profile cache so the status
  // editor pre-fills from it. POST /providers/status success seeds the same
  // cache directly — the two never fetch over each other.
  useEffect(() => {
    if (!isProvider || statusSync !== 'idle') return;
    let cancelled = false;
    setStatusSync('loading');
    (async () => {
      try {
        const { data } = await authApi.getCurrentProviderStatus();
        if (!cancelled) {
          seedCurrentStatus(data);
          setStatusSync('synced');
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err?.response?.status === 404) {
          // "No status set yet" (response shape undocumented — 404 assumed).
          // Fall back to whatever the profile object already carries.
          setStatusSync('notset');
        } else if (err?.response?.status === 401) {
          setStatusSync('error'); // interceptor handles refresh/redirect
        } else {
          setStatusSync('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isProvider, statusSync, seedCurrentStatus]);

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton />
        <Text style={[styles.headerTitle, { color: c.text }]}>{t('prof_title')}</Text>
        {isProvider && status === 'ready' ? (
          <TouchableOpacity onPress={() => router.push('/profile/edit-provider')} accessibilityLabel={t('ep_title')}>
            <Text style={[styles.editBtnText, { color: c.primary }]}>{t('prov_edit')}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* P3-A — the tabs that absorb the old Documents / Certifications entries. */}
      {isProvider ? (
        <View style={[styles.tabs, { borderBottomColor: c.border, backgroundColor: c.surface }]}>
          {TABS.map((entry) => {
            const active = tab === entry.key;
            return (
              <TouchableOpacity
                key={entry.key}
                style={[styles.tab, active && { borderBottomColor: c.primary }]}
                onPress={() => setTab(entry.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.tabText, { color: active ? c.primary : c.mutedForeground }]}
                  numberOfLines={1}
                >
                  {entry.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {tab === 'documents' ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          <DocumentsSection />
        </ScrollView>
      ) : tab === 'certifications' ? (
        <CertificationsScreen embedded />
      ) : !isProvider ? (
        <View style={{ padding: 20 }}>
          <View style={styles.statGrid}>
            {[
              { label: t('prof_jobs_done'), value: clientStats.profile?.total_completed_jobs ?? 0, icon: 'check-circle' as const },
              { label: t('prof_active_jobs'), value: clientStats.profile?.total_active_jobs ?? 0, icon: 'clock' as const },
              { label: t('cstat_spent'), value: formatAmountSpent(clientStats.profile?.total_amount_spent), icon: 'dollar-sign' as const },
            ].map((s) => (
              <View key={s.label} style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
                <Feather name={s.icon} size={18} color={c.primary} />
                <Text style={[styles.statValue, { color: c.text }]}>{s.value}</Text>
                <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : status === 'idle' || status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={c.primary} />
        </View>
      ) : status === 'none' ? (
        // "No provider profile yet" — NOT a broken dashboard. The mobile
        // create-profile flow doesn't exist yet (POST task pending), so show
        // an explanatory state instead of routing.
        <View style={[styles.stateCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Feather name="user-plus" size={28} color={c.primary} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('prov_none_title')}</Text>
          <Text style={[styles.stateMsg, { color: c.mutedForeground }]}>{t('prov_none_msg')}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: c.primary, borderColor: c.primary }]}
            onPress={() => router.push('/profile/create-provider')}
          >
            <Text style={[styles.retryText, { color: c.primaryForeground }]}>{t('prov_none_cta')}</Text>
          </TouchableOpacity>
        </View>
      ) : status === 'error' ? (
        <View style={[styles.stateCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Feather name="wifi-off" size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('prov_err_title')}</Text>
          <Text style={[styles.stateMsg, { color: c.mutedForeground }]}>{t(errorMessage ?? 'prov_err_generic')}</Text>
          <TouchableOpacity style={[styles.retryBtn, { borderColor: c.border }]} onPress={refresh}>
            <Text style={[styles.retryText, { color: c.primary }]}>{t('prov_retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : profile ? (
        <FlatList
          ListHeaderComponent={
            <View style={{ padding: 20, paddingBottom: 0 }}>
              {/* Availability — the profile's own is_available boolean, which is
                  exactly what "Change" edits (authApi.updateProviderAvailability).
                  The approval-state head (current_status) is NOT the availability
                  value and is never shown as one; it only feeds the reason line
                  below. */}
              <View style={[styles.availCard, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={[styles.availDot, { backgroundColor: profile.is_available ? c.success : c.warning }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.availLabel, { color: c.mutedForeground }]}>{t('prov_availability')}</Text>
                  <Text style={[styles.availValue, { color: c.text }]}>
                    {profile.is_available ? t('prov_available') : t('prov_unavailable')}
                  </Text>
                  {statusSync === 'loading' && !currentStatus ? (
                    <View style={[styles.statusSyncSkeleton, { backgroundColor: c.border }]} />
                  ) : statusSync === 'notset' && !currentStatus ? (
                    <Text style={[styles.availReason, { color: c.mutedForeground }]}>{t('cst_not_set')}</Text>
                  ) : profile.current_status?.reason ? (
                    <Text style={[styles.availReason, { color: c.mutedForeground }]}>{profile.current_status.reason}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={[styles.statusChangeBtn, { borderColor: c.border }]}
                  onPress={statusEditorOpen ? () => setStatusEditorOpen(false) : openStatusEditor}
                  disabled={statusSaving}
                  accessibilityLabel={t('ps_change')}
                >
                  {statusSaving ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : (
                    <Text style={[styles.statusChangeText, { color: c.primary }]}>{statusEditorOpen ? t('ps_cancel') : t('ps_change')}</Text>
                  )}
                </TouchableOpacity>
              </View>

              {statusEditorOpen && profile ? (
                <View style={[styles.statusEditor, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.statusEditorLabel, { color: c.mutedForeground }]}>{t('ps_pick_status')}</Text>
                  <View style={styles.statusChips}>
                    {AVAILABILITY_OPTIONS.map((opt) => {
                      const selected = statusValue === opt;
                      return (
                        <TouchableOpacity
                          key={opt}
                          style={[
                            styles.statusChip,
                            { borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.primaryLight : 'transparent' },
                          ]}
                          onPress={() => setStatusValue(opt)}
                          disabled={statusSaving}
                        >
                          <View style={[styles.statusChipDot, { backgroundColor: opt === 'available' ? c.success : c.warning }]} />
                          <Text style={[styles.statusChipText, { color: selected ? c.primary : c.text }]}>{t(AVAILABILITY_LABEL_KEYS[opt])}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TouchableOpacity
                    style={[styles.statusSaveBtn, { backgroundColor: c.primary, opacity: !statusValue || statusSaving ? 0.5 : 1 }]}
                    onPress={handleStatusSave}
                    disabled={!statusValue || statusSaving}
                  >
                    {statusSaving ? (
                      <ActivityIndicator size="small" color={c.primaryForeground} />
                    ) : (
                      <Text style={[styles.statusSaveText, { color: c.primaryForeground }]}>{t('ps_save')}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Status History — live GET /providers/status-history log.
                  Entries have NO id/timestamp (live-spec verified): keyed by
                  index, no "when" shown — flagged to the team. Current entry
                  gets a badge. */}
              <View style={[styles.skillsCard, { backgroundColor: c.card, borderColor: c.border, marginTop: 12 }]}>
                <View style={styles.dashHeader}>
                  <Text style={[styles.sectionTitle, { color: c.mutedForeground, marginTop: 0, marginBottom: 0 }]}>{t('sh_title')}</Text>
                  {histState === 'loading' ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : (
                    <TouchableOpacity style={styles.dashRefresh} onPress={refreshHistory} accessibilityLabel={t('prov_refresh')}>
                      <Feather name="refresh-cw" size={12} color={c.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </View>
                {histState === 'error' ? (
                  <View style={styles.dashStateRow}>
                    <Text style={[styles.dashError, { color: c.destructive }]}>{t(histError ?? 'prov_err_generic')}</Text>
                    <TouchableOpacity onPress={refreshHistory}>
                      <Text style={[styles.dashRetry, { color: c.primary }]}>{t('prov_retry')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : histState === 'ready' && histEntries && histEntries.length === 0 ? (
                  <Text style={[styles.shEmpty, { color: c.mutedForeground }]}>{t('sh_empty')}</Text>
                ) : histState === 'ready' && histEntries ? (
                  <View style={{ marginTop: 10 }}>
                    {histEntries.map((entry, idx) => (
                      <View key={`sh-${idx}`} style={[styles.shRow, idx > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                        <View style={[styles.statusChipDot, { backgroundColor: statusDotColor(entry.status, c), marginTop: 5 }]} />
                        <View style={{ flex: 1 }}>
                          <View style={styles.shRowTop}>
                            <Text style={[styles.shStatus, { color: c.text }]}>{entry.status.replace(/_/g, ' ')}</Text>
                            {entry.is_current ? (
                              <View style={[styles.shBadge, { backgroundColor: c.primaryLight }]}>
                                <Text style={[styles.shBadgeText, { color: c.primary }]}>{t('sh_current')}</Text>
                              </View>
                            ) : null}
                          </View>
                          {entry.reason ? (
                            <Text style={[styles.shReason, { color: c.mutedForeground }]}>{entry.reason}</Text>
                          ) : null}
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              {/* Activity Overview — live GET /providers/dashboard summary
                  (user_id, job counts, is_available, is_active only).
                  Rendered strictly from that response — no fabricated fields. */}
              {dashSummary && (
                <View style={[styles.skillsCard, { backgroundColor: c.card, borderColor: c.border, marginTop: 12 }]}>
                  <View style={styles.dashHeader}>
                    <Text style={[styles.sectionTitle, { color: c.mutedForeground, marginTop: 0, marginBottom: 0 }]}>{t('db_title')}</Text>
                    {dashStatus === 'loading' ? (
                      <ActivityIndicator size="small" color={c.primary} />
                    ) : (
                      <TouchableOpacity style={styles.dashRefresh} onPress={refreshDashboard} accessibilityLabel={t('prov_refresh')}>
                        <Feather name="refresh-cw" size={12} color={c.mutedForeground} />
                      </TouchableOpacity>
                    )}
                  </View>
                  <View style={[styles.dashGrid, { marginTop: 12 }]}>
                    <View style={[styles.dashCell, { backgroundColor: c.background, borderColor: c.border }]}>
                      <Feather name="check-circle" size={16} color={c.primary} />
                      <Text style={[styles.dashCellLabel, { color: c.mutedForeground }]}>{t('db_jobs_completed')}</Text>
                      <Text style={[styles.dashCellValue, { color: c.text }]}>{dashSummary.total_jobs_completed}</Text>
                    </View>
                    <View style={[styles.dashCell, { backgroundColor: c.background, borderColor: c.border }]}>
                      <Feather name="zap" size={16} color={c.warning} />
                      <Text style={[styles.dashCellLabel, { color: c.mutedForeground }]}>{t('db_jobs_inprogress')}</Text>
                      <Text style={[styles.dashCellValue, { color: c.text }]}>{dashSummary.total_jobs_inprogress}</Text>
                    </View>
                  </View>
                  <View style={[styles.dashGrid, { marginTop: 10 }]}>
                    <View style={[styles.dashCell, { backgroundColor: c.background, borderColor: c.border }]}>
                      <View style={[styles.dashDot, { backgroundColor: dashSummary.is_available ? c.success : c.mutedForeground }]} />
                      <Text style={[styles.dashCellLabel, { color: c.mutedForeground }]}>{t('db_is_available')}</Text>
                      <Text style={[styles.dashCellValue, { color: c.text }]}>{dashSummary.is_available ? t('dash_yes') : t('dash_no')}</Text>
                    </View>
                    <View style={[styles.dashCell, { backgroundColor: c.background, borderColor: c.border }]}>
                      <View style={[styles.dashDot, { backgroundColor: dashSummary.is_active ? c.success : c.destructive }]} />
                      <Text style={[styles.dashCellLabel, { color: c.mutedForeground }]}>{t('db_is_active')}</Text>
                      <Text style={[styles.dashCellValue, { color: c.text }]}>{dashSummary.is_active ? t('dash_yes') : t('dash_no')}</Text>
                    </View>
                  </View>
                  {dashStatus === 'error' ? (
                    <View style={styles.dashStateRow}>
                      <Text style={[styles.dashError, { color: c.destructive }]}>{t('db_err_generic')}</Text>
                      <TouchableOpacity onPress={refreshDashboard}>
                        <Text style={[styles.dashRetry, { color: c.primary }]}>{t('prov_retry')}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              )}

              {/* Skills — live GET /providers/me/skills. ACTIVE skills are what make
                  jobs for those services rank first in Available jobs, so this card
                  reports the real list and links to the screen that manages it. */}
              <View style={[styles.skillsCard, { backgroundColor: c.card, borderColor: c.border, marginTop: 12 }]}>
                <View style={styles.dashHeader}>
                  <Text style={[styles.sectionTitle, { color: c.mutedForeground, marginTop: 0, marginBottom: 0 }]}>
                    {t('prov_skills_title')}
                  </Text>
                  {skillsStatus === 'loading' ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : (
                    <TouchableOpacity style={styles.dashRefresh} onPress={() => void refreshSkills()} accessibilityLabel={t('prov_refresh')}>
                      <Feather name="refresh-cw" size={12} color={c.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </View>

                {skillsStatus === 'error' ? (
                  <View style={styles.dashStateRow}>
                    <Text style={[styles.dashError, { color: c.destructive }]}>{t('skills_err_load')}</Text>
                    <TouchableOpacity onPress={() => void loadSkills(true)}>
                      <Text style={[styles.dashRetry, { color: c.primary }]}>{t('skills_retry')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : mySkills && mySkills.length > 0 ? (
                  <>
                    <Text style={[styles.skillsCount, { color: c.success }]}>
                      {t('prov_skills_active_count', { n: countActiveSkills(mySkills) })}
                    </Text>
                    {sortSkills(mySkills).map((skill) => (
                      <View key={skill.id} style={[styles.skillsLine, { borderTopColor: c.border }]}>
                        <Feather
                          name="award"
                          size={13}
                          color={skill.is_active ? c.success : c.mutedForeground}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.skillsLineText, { color: c.text }]} numberOfLines={1}>
                            {skill.service_title ?? t('skills_service_fallback', { id: skill.service_id })}
                          </Text>
                          {skill.category_name ? (
                            <Text style={[styles.skillsLineSub, { color: c.mutedForeground }]} numberOfLines={1}>
                              {skill.category_name}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.skillsLineState,
                            { color: skill.is_active ? c.success : c.mutedForeground },
                          ]}
                        >
                          {skill.is_active ? t('skills_active') : t('skills_inactive')}
                        </Text>
                      </View>
                    ))}
                  </>
                ) : skillsStatus === 'ready' ? (
                  <Text style={[styles.shEmpty, { color: c.mutedForeground }]}>{t('prov_skills_empty')}</Text>
                ) : null}

                <TouchableOpacity
                  style={[styles.skillsManage, { borderColor: c.primary }]}
                  onPress={() => router.push('/profile/skills' as any)}
                  accessibilityRole="button"
                >
                  <Feather name="settings" size={14} color={c.primary} />
                  <Text style={[styles.skillsManageText, { color: c.primary }]}>{t('prov_skills_manage')}</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.skillsCard, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.skillRow}>
                  <MaterialCommunityIcons name="badge-account-outline" size={18} color={c.primary} />
                  <View>
                    <Text style={[styles.skillLabel, { color: c.mutedForeground }]}>{t('prov_type')}</Text>
                    <Text style={[styles.skillValue, { color: c.text }]}>{profile.provider_type}</Text>
                  </View>
                </View>
                {profile.bio ? (
                  <View style={[styles.skillRow, { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12, marginTop: 12 }]}>
                    <MaterialCommunityIcons name="text-account" size={18} color={c.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.skillLabel, { color: c.mutedForeground }]}>{t('prov_bio')}</Text>
                      <Text style={[styles.skillValue, { color: c.text }]}>{htmlToPlainText(profile.bio)}</Text>
                    </View>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('prof_metrics')}</Text>
              <View style={styles.statGrid}>
                <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Feather name="star" size={18} color={c.rating} />
                  <Text style={[styles.statValue, { color: c.text }]}>{profile.star_rating.toFixed(1)}</Text>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{t('prof_rating')}</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Feather name="check-circle" size={18} color={c.primary} />
                  <Text style={[styles.statValue, { color: c.text }]}>{profile.total_jobs_completed}</Text>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{t('prof_jobs_done')}</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Feather name="zap" size={18} color={c.warning} />
                  <Text style={[styles.statValue, { color: c.text }]}>{profile.response_time_avg}m</Text>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{t('prof_avg_response')}</Text>
                </View>
              </View>

              {/* Credibility score straight from the API (was mock-calculated). */}
              <View style={[styles.scoreCard, { backgroundColor: c.primaryLight }]}>
                <Text style={[styles.scoreLabel, { color: c.primary }]}>{t('prof_score')}</Text>
                <Text style={[styles.scoreValue, { color: c.primary }]}>{profile.credibility_score}/100</Text>
              </View>

              <TouchableOpacity style={[styles.refreshBtn, { borderColor: c.border }]} onPress={refresh}>
                <Feather name="refresh-cw" size={13} color={c.mutedForeground} />
                <Text style={[styles.refreshText, { color: c.mutedForeground }]}>{t('prov_refresh')}</Text>
              </TouchableOpacity>

              <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('prof_history')}</Text>
            </View>
          }
          data={JOB_HISTORY}
          keyExtractor={(j) => j.id}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }}
          ListEmptyComponent={
            <EmptyState
              icon="briefcase"
              title={t('empty_job_history_title')}
              subtitle={t('empty_job_history_sub')}
            />
          }
          renderItem={({ item }) => (
            <View style={[styles.historyRow, { borderBottomColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.historyClient, { color: c.text }]}>{item.clientName}</Text>
                <Text style={[styles.historyMeta, { color: c.mutedForeground }]}>{item.category} · {item.date}</Text>
              </View>
              <View style={styles.historyRating}>
                <Feather name="star" size={13} color={c.rating} />
                <Text style={[styles.historyRatingText, { color: c.text }]}>{item.ratingGiven.toFixed(1)}</Text>
              </View>
            </View>
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stateCard: { margin: 20, borderWidth: 1, borderRadius: 14, padding: 24, alignItems: 'center', gap: 10 },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16, textAlign: 'center' },
  stateMsg: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  editBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  retryBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9, marginTop: 6 },
  retryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  availCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 12 },
  availDot: { width: 10, height: 10, borderRadius: 5 },
  availLabel: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  availValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginTop: 2, textTransform: 'capitalize' },
  availReason: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 4 },
  rateValue: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  rateLabel: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  statGrid: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 14, alignItems: 'center', gap: 6 },
  statValue: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  statLabel: { fontFamily: 'Manrope_400Regular', fontSize: 11, textAlign: 'center' },
  skillsCard: { borderWidth: 1, borderRadius: 14, padding: 16 },
  skillsCount: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, marginTop: 12 },
  skillsLine: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1 },
  skillsLineText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  skillsLineSub: { fontFamily: 'Manrope_400Regular', fontSize: 10, marginTop: 1 },
  skillsLineState: { fontFamily: 'Manrope_600SemiBold', fontSize: 10 },
  skillsManage: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
  },
  skillsManageText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  skillRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skillLabel: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  skillValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginTop: 2 },
  sectionTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.7, marginTop: 22, marginBottom: 10 },
  scoreCard: { borderRadius: 14, padding: 16, alignItems: 'center', marginTop: 14 },
  scoreLabel: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  scoreValue: { fontFamily: 'Manrope_700Bold', fontSize: 22, marginTop: 2 },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginTop: 14 },
  refreshText: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  dashHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dashRefresh: { padding: 4 },
  dashGrid: { flexDirection: 'row', gap: 10 },
  dashCell: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center', gap: 4 },
  dashCellLabel: { fontFamily: 'Manrope_400Regular', fontSize: 10.5, textAlign: 'center' },
  dashCellValue: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  dashDot: { width: 9, height: 9, borderRadius: 4.5 },
  dashStateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  dashError: { fontFamily: 'Manrope_400Regular', fontSize: 11, flex: 1 },
  dashRetry: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, marginLeft: 8 },
  statusSyncSkeleton: { width: 120, height: 12, borderRadius: 6, marginTop: 4 },
  statusChangeBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, minWidth: 74, alignItems: 'center' },
  statusChangeText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  statusEditor: { borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 10, gap: 10 },
  statusEditorLabel: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  statusChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  statusChipDot: { width: 8, height: 8, borderRadius: 4 },
  statusChipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textTransform: 'capitalize' },
  statusSaveBtn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  statusSaveText: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  shEmpty: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 10 },
  shRow: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  shRowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shStatus: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, textTransform: 'capitalize' },
  shBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  shBadgeText: { fontFamily: 'Manrope_600SemiBold', fontSize: 10 },
  shReason: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, marginTop: 3, lineHeight: 16 },
  historyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1 },
  historyClient: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  historyMeta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 2 },
  historyRating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  historyRatingText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
});
