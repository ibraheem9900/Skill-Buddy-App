import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import JobCard from '@/components/JobCard';
import EmptyState from '@/components/EmptyState';
import NearbyJobsFeed from '@/components/NearbyJobsFeed';
import MyBidsFeed from '@/components/MyBidsFeed';
import JobsSortSheet from '@/components/JobsSortSheet';
import TabGreenHeader from '@/components/TabGreenHeader';
import { filterJobsBySearch, isClientProfileMissing, resolveJobsViewState } from '@/lib/jobList';
import { jobDetailsRoute } from '@/lib/jobRoute';
import { resolveJobStatus } from '@/lib/jobStatus';
import useJobList from '@/hooks/useJobList';
import useJobHistory from '@/hooks/useJobHistory';
import {
  HISTORY_FILTERS,
  filterHistoryRows,
  summarizeHistory,
  type HistoryFilter,
} from '@/lib/jobHistory';
import {
  DEFAULT_JOB_SORT,
  hasDistanceData,
  sortJobs,
  type JobSort,
  type JobSortKey,
} from '@/lib/jobSort';
import {
  addHiddenId,
  filterHiddenJobs,
  readHiddenJobIds,
  removeHiddenId,
  writeHiddenJobIds,
} from '@/lib/hiddenJobs';
import { useRole } from '@/context/RoleContext';
import type { JobListItem } from '@/types';
import type { TranslationKey } from '@/context/LanguageContext';
import { withTabPagerPage } from '@/components/tabBar/TabPagerPage';

/**
 * The client's job list, backed by GET /api/v1/jobs.
 *
 * The list endpoint returns a bare array of the LIGHT job summary, so each card
 * renders only those fields; tapping a card opens the details screen, which
 * is the screen that loads GET /api/v1/jobs/{job_id}.
 *
 * Pagination is offset-based (limit 20), and a page shorter than the limit ends
 * the list — there is no total count to read (see hooks/useJobList).
 *
 * HEADER (FIX): the SAME green TabGreenHeader the Services tab uses — green
 * behind the status bar, rounded bottom, light status-bar icons, "Jobs /
 * My Jobs" on the left, the white "Post a Job" pill on the right, and the
 * white search bar + square filter button underneath (client mode only). The
 * filter button opens the SAME JobsFilterSheet as before.
 *
 * SEARCH: debounced 300 ms, client-side over the loaded pages, matching the
 * job title and the READABLE, translated status label — combined with (never
 * replacing) the server-side filters, because the filters already shaped
 * `jobs` before search runs. A search with no hits shows its own "No jobs
 * found" state, distinct from the fetch-error card.
 *
 * FILTERS: one slim row below the header — the active-filter chips (each
 * removable), a Reset action, and the result count. The filters themselves
 * live in a single bottom sheet (components/JobsFilterSheet) built with the
 * same sheet component as every other picker, and the sheet edits a local
 * draft so opening it can never change the list.
 *
 * STATES: a 200 with an empty array is an EMPTY state (with and without filters),
 * and an error card appears only for a real failure — with a message that matches
 * the actual cause ('network' is the only one allowed to mention the connection).
 *
 * The provider-side view has TWO tabs, each with a real source behind it:
 *   Available  GET /api/v1/providers/me/nearby-jobs (components/NearbyJobsFeed)
 *   My Bids    GET /api/v1/bids/mine                (components/MyBidsFeed)
 * "Active" stays HIDDEN: no endpoint lists a provider's active jobs yet.
 * Provider mode uses the same green header (title + subtitle), but no search,
 * no Post button and no client filters — its own chip row below drives it.
 */

/**
 * The provider's own tabs: "Available" and "My Bids". Both have an endpoint they
 * can fill. "Active" is deliberately NOT here — see the file header.
 */
type ProviderTab = 'available' | 'myBids';

/** The provider's chips, in order. Only tabs with an endpoint behind them. */
const PROVIDER_TABS: { key: ProviderTab; labelKey: TranslationKey }[] = [
  { key: 'available', labelKey: 'nearby_tab_available' },
  { key: 'myBids', labelKey: 'mybids_tab' },
];

function JobsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();
  const { activeRole } = useRole();
  const [providerTab, setProviderTab] = useState<ProviderTab>('available');
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [sort, setSort] = useState<JobSort>(DEFAULT_JOB_SORT);
  /** What the user typed — updates instantly so every keystroke is visible. */
  const [searchText, setSearchText] = useState('');
  /** The filtering query — a 300 ms-debounced copy of searchText. */
  const [query, setQuery] = useState('');
  /**
   * REMOVED JOBS (client list): finished jobs the user removed, hidden on this
   * device for THIS user id. Local-only by design — there is no remove-job
   * endpoint (see lib/jobRemoval for the evidence and the backend spec).
   */
  const userId = user?.id ?? null;
  const [hiddenJobIds, setHiddenJobIds] = useState<number[]>([]);
  /** The card currently fading out (its row is dropped right after). */
  const [removingJobId, setRemovingJobId] = useState<number | null>(null);
  /** A short confirmation (or error) message shown above the tab bar. */
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const providerMode = activeRole === 'PROVIDER';
  const TAB_HEIGHT = Platform.OS === 'web' ? 84 : 60;

  /** Client: Active jobs (GET /jobs) or finished jobs (per-status reads). */
  const [clientView, setClientView] = useState<'active' | 'history'>('active');
  const history = useJobHistory(!providerMode && clientView === 'history');
  /** Part 3 — the documented default is "Successful" (Approved + Closed). */
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('successful');
  const historyRows = useMemo(
    () => filterHistoryRows(history.jobs, historyFilter),
    [history.jobs, historyFilter]
  );
  const historySummary = useMemo(() => summarizeHistory(history.jobs, historyFilter), [history.jobs, historyFilter]);

  const {
    status,
    jobs,
    hasMore,
    loadingMore,
    refreshing,
    inlineError,
    serverMessage,
    failure,
    refresh,
    retry,
    loadMore,
  } = useJobList();

  // 401 handling. The shared axios client already refreshes the access token
  // and replays the request once; if that refresh fails the session is over and
  // AuthContext clears the user. Send the user to login rather than leaving a
  // dead list behind a Retry button that can only fail the same way.
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) router.replace('/(auth)/login' as any);
  }, [authLoading, isAuthenticated, router]);

  // Search debounce — same 300 ms rhythm as the Services tab.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  /** Load this user's removed-job ids (an account switch reads its own list). */
  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setHiddenJobIds([]);
      return;
    }
    void readHiddenJobIds(userId).then((ids) => {
      if (!cancelled) setHiddenJobIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /** Show a short-lived message (a failed removal gets the error tone). */
  const showToast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  /**
   * Remove a finished job from THIS list.
   *
   * The card fades out first (180 ms), then the id is added to the hidden list
   * and persisted. A failed write restores the id AND the card, and says so — a
   * removal must never look successful when it was not stored.
   */
  const confirmRemoveJob = useCallback(
    (job: JobListItem) => {
      Alert.alert(t('jobs_remove_confirm_title'), t('jobs_remove_confirm_msg'), [
        { text: t('action_cancel'), style: 'cancel' },
        {
          text: t('jobs_remove_confirm_ok'),
          style: 'destructive',
          onPress: () => {
            setRemovingJobId(job.id);
            setTimeout(() => {
              const previous = hiddenJobIds;
              const next = addHiddenId(previous, job.id);
              setHiddenJobIds(next);
              setRemovingJobId(null);
              void writeHiddenJobIds(userId, next).then((stored) => {
                if (stored) {
                  showToast(t('jobs_removed_toast'));
                } else {
                  setHiddenJobIds(removeHiddenId(next, job.id));
                  showToast(t('jobs_remove_failed'), 'error');
                }
              });
            }, 180);
          },
        },
      ]);
    },
    [hiddenJobIds, showToast, t, userId]
  );

  const searchActive = query.trim().length > 0;

  // ONE decision for the whole screen: a 200 + [] is an empty state (never an
  // error), and an error card only appears when nothing is on screen.
  const view = resolveJobsViewState({ status, jobCount: jobs.length, hasFilters: false });

  /**
   * The visible rows: the server-filtered list narrowed by the search text.
   * The label resolver injects the READABLE translated status label (the same
   * one the cards show), keeping the filter rule a pure helper in lib/jobList.
   */
  const searched = useMemo(() => {
    if (!searchActive) return jobs;
    return filterJobsBySearch(
      jobs,
      query,
      () => '',
      (job) => t(resolveJobStatus(job).labelKey)
    );
  }, [jobs, query, searchActive, t]);

  /**
   * What the list actually renders: the fetched, filtered, searched rows MINUS
   * the jobs this user has removed. The counter reads from this, so it always
   * matches the cards on screen.
   */
  const visibleJobs = useMemo(
    () => sortJobs(filterHiddenJobs(searched, hiddenJobIds), sort),
    [searched, hiddenJobIds, sort]
  );

  const distanceAvailable = useMemo(() => hasDistanceData(jobs), [jobs]);
  const sortLabelKey: Record<JobSortKey, TranslationKey> = {
    created: 'jobs_sort_created',
    time: 'jobs_sort_time',
    amount: 'jobs_sort_amount',
    distance: 'jobs_sort_distance',
    hours: 'jobs_sort_hours',
  };

  const clearSearch = () => {
    setSearchText('');
    setQuery('');
  };

  /** One action for the Reset button and the search-empty state. */
  const clearAll = () => {
    clearSearch();
    setSort(DEFAULT_JOB_SORT);
  };

  const openJob = (job: JobListItem) => {
    // ROUND 18: the old `{ href, params }` object is NOT an expo-router route
    // (the object form is `{ pathname, params }`), so the push silently did
    // nothing. `jobDetailsRoute` builds the valid shape and only ever adds a
    // finite numeric distance as a string.
    const route = jobDetailsRoute({
      id: job.id,
      distance_km: (job as unknown as { distance_km?: unknown }).distance_km,
    });
    try {
      router.push(route as any);
    } catch (error) {
      // Never swallow a navigation failure silently again.
      console.error('[jobs] could not open job details', job.id, error);
    }
  };

  /**
   * The failure card: ONE message per real cause. Only a genuine connectivity
   * failure may say "check your connection"; a rejected request shows the
   * backend's own text, and "Client profile not found" gets its own explanation
   * (the app cannot create that profile — the live API has no endpoint for it).
   */
  const errorCard = useMemo(() => {
    const kind = failure?.kind ?? 'unknown';
    const message = failure?.message ?? null;

    let titleKey: TranslationKey = 'jobs_error_unknown_title';
    let bodyKey: TranslationKey | null = 'jobs_error_unknown_msg';
    let icon: keyof typeof Feather.glyphMap = 'alert-triangle';
    let body = t('jobs_error_unknown_msg');

    if (kind === 'network') {
      titleKey = 'jobs_error_network_title';
      bodyKey = 'jobs_error_network_msg';
      icon = 'wifi-off';
    } else if (kind === 'timeout') {
      titleKey = 'jobs_error_timeout_title';
      bodyKey = 'jobs_error_timeout_msg';
      icon = 'clock';
    } else if (kind === 'server') {
      titleKey = 'jobs_error_server_title';
      bodyKey = 'jobs_error_server_msg';
    } else if (kind === 'unauthorized' || status === 'unauthorized') {
      titleKey = 'jobs_session_title';
      bodyKey = 'jobs_unauthorized_msg';
      icon = 'lock';
    } else if (kind === 'client-profile' || isClientProfileMissing(message)) {
      titleKey = 'jobs_error_profile_title';
      bodyKey = 'jobs_error_profile_msg';
      icon = 'user-x';
    } else if (
      kind === 'badrequest' ||
      kind === 'forbidden' ||
      kind === 'notfound' ||
      kind === 'conflict' ||
      kind === 'invalid'
    ) {
      // The backend's own readable text is the most useful copy for a rejected
      // request; the generic line is only the fallback.
      titleKey = 'jobs_load_error';
      bodyKey = null;
      icon = 'alert-circle';
    }

    if (bodyKey) body = t(bodyKey);
    else body = message ?? serverMessage ?? t('jobs_load_error_sub');

    return (
      <View style={styles.stateWrap}>
        <View style={[styles.stateCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Feather name={icon} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t(titleKey)}</Text>
          <Text style={[styles.stateText, { color: c.mutedForeground }]}>{body}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: c.primary }]}
            onPress={retry}
            accessibilityRole="button"
          >
            <Text style={[styles.retryText, { color: c.primaryForeground }]}>{t('jobs_retry')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }, [c, failure, retry, serverMessage, status, t]);

  const footer = () => {
    if (loadingMore) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator color={c.primary} />
        </View>
      );
    }
    if (inlineError) {
      return (
        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: c.mutedForeground }]}>
            {t('jobs_inline_error')}
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* ── SHARED green header — the same surface the Services tab uses ──── */}
      <TabGreenHeader
        title={t('jobs_title')}
        subtitle={providerMode ? t('nearby_header_subtitle') : t('jobs_my_jobs')}
        right={
          providerMode ? null : (
            <TouchableOpacity
              style={styles.postBtn}
              onPress={() => router.push('/job/post' as any)}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Feather name="plus" size={16} color={c.headerBg} />
              <Text style={[styles.postBtnText, { color: c.headerBg }]}>{t('post_a_job')}</Text>
            </TouchableOpacity>
          )
        }
        search={
          providerMode
            ? null
            : {
                value: searchText,
                onChange: setSearchText,
                onClear: clearSearch,
                placeholder: t('jobs_search_placeholder'),
              }
        }
        filter={
          providerMode
            ? null
            : {
                onPress: () => setSortSheetOpen(true),
                label: t('jobs_sort_title'),
              }
        }
      />

      {providerMode ? (
        <>
          {/* The provider's tabs — see ProviderTab for why "Active" is absent. */}
          <View style={[styles.filterBlock, { borderBottomColor: c.border }]}>
            <View style={styles.filterRow}>
              {PROVIDER_TABS.map(({ key, labelKey }) => {
                const active = providerTab === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.chip, { backgroundColor: active ? c.primary : c.muted }]}
                    onPress={() => setProviderTab(key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? c.primaryForeground : c.mutedForeground },
                      ]}
                    >
                      {t(labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Both feeds stay MOUNTED (the rules of hooks) and the `enabled` flag
              decides which one performs requests — switching a chip therefore
              keeps the other list's data for the way back. */}
          {providerTab === 'available' ? (
            <NearbyJobsFeed enabled bottomInset={TAB_HEIGHT + insets.bottom} />
          ) : (
            <MyBidsFeed enabled bottomInset={TAB_HEIGHT + insets.bottom} />
          )}
        </>
      ) : (
        <>
          {/* ONE slim summary row: the active sort (a button, not a filter
              popup) and the result count. */}
          <View style={[styles.filterBlock, { borderBottomColor: c.border }]}>
            <View style={styles.filterRow}>
              {(['active', 'history'] as const).map((key) => {
                const active = clientView === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.chip, { backgroundColor: active ? c.primary : c.muted }]}
                    onPress={() => setClientView(key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? c.primaryForeground : c.mutedForeground },
                      ]}
                    >
                      {t(key === 'active' ? 'history_tab_active' : 'history_tab_history')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {clientView === 'active' ? (
          <View style={[styles.summaryRow, { borderBottomColor: c.border }]}>
            <TouchableOpacity
              style={[styles.activeChip, { backgroundColor: c.primaryLight, borderColor: c.primary }]}
              onPress={() => setSortSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('jobs_sort_title')}
            >
              <Feather name="sliders" size={12} color={c.primary} />
              <Text style={[styles.activeChipText, { color: c.primary }]} numberOfLines={1}>
                {t(sortLabelKey[sort.key])}
              </Text>
              <Feather name={sort.direction === 'asc' ? 'arrow-up' : 'arrow-down'} size={11} color={c.primary} />
            </TouchableOpacity>
            <Text style={[styles.resultCount, { color: c.mutedForeground }]}>
              {t('jobs_result_count', { n: visibleJobs.length })}
            </Text>
          </View>
          ) : null}

          {clientView === 'history' ? (
            <FlatList
              data={historyRows}
              keyExtractor={(job) => `h-${job.id}`}
              contentContainerStyle={{
                padding: 20,
                paddingBottom: TAB_HEIGHT + insets.bottom + 20,
                flexGrow: 1,
              }}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={history.refreshing}
                  onRefresh={history.refresh}
                  tintColor={c.primary}
                  colors={[c.primary]}
                />
              }
              // Real offset pagination: each finished status keeps its own
              // cursor (hooks/useJobHistory), so scrolling keeps loading older
              // rows until every status is exhausted.
              onEndReachedThreshold={0.4}
              onEndReached={() => {
                if (history.hasMore) void history.loadMore();
              }}
              ListHeaderComponent={
                <View style={{ paddingBottom: 12, gap: 8 }}>
                  {/* Four chips, "Successful" first because it is the default. */}
                  <View style={styles.filterRow}>
                    {HISTORY_FILTERS.map((key) => {
                      const active = historyFilter === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[styles.chip, { backgroundColor: active ? c.primary : c.muted }]}
                          onPress={() => setHistoryFilter(key)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: active ? c.primaryForeground : c.mutedForeground },
                            ]}
                          >
                            {t(
                              key === 'successful'
                                ? 'hist_filter_successful'
                                : key === 'all'
                                  ? 'hist_filter_all'
                                  : key === 'cancelled'
                                    ? 'hist_filter_cancelled'
                                    : 'hist_filter_expired'
                            )}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {/* Count only: GET /jobs sends no per-row amount, so a
                      "total spent" figure would be invented. */}
                  {historyFilter === 'successful' && historySummary.count > 0 ? (
                    <Text style={[styles.footerText, { color: c.mutedForeground }]}>
                      {t('hist_count_successful', { n: historySummary.count })}
                    </Text>
                  ) : null}
                  {historyFilter === 'expired' ? (
                    <Text style={[styles.footerText, { color: c.mutedForeground }]}>{t('hist_expired_na')}</Text>
                  ) : null}
                  {history.status === 'error' ? (
                    <TouchableOpacity onPress={history.retry} accessibilityRole="button">
                      <Text style={[styles.footerText, { color: c.mutedForeground }]}>
                        {t('history_error')} · {t('jobs_retry')}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              }
              ListFooterComponent={
                history.loadingMore ? (
                  <View style={styles.footer}>
                    <ActivityIndicator color={c.primary} />
                  </View>
                ) : history.inlineError ? (
                  <TouchableOpacity
                    onPress={() => void history.loadMore()}
                    style={styles.footer}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.footerText, { color: c.mutedForeground }]}>
                      {t('jobs_inline_error')} · {t('jobs_retry')}
                    </Text>
                  </TouchableOpacity>
                ) : history.jobs.length > 0 && !history.hasMore ? (
                  <View style={styles.footer}>
                    <Text style={[styles.footerText, { color: c.mutedForeground }]}>
                      {t('history_end')}
                    </Text>
                  </View>
                ) : null
              }
              ListEmptyComponent={
                history.status === 'loading' ? (
                  <View style={styles.stateWrap}>
                    <ActivityIndicator color={c.primary} />
                  </View>
                ) : (
                  <EmptyState
                    icon="clock"
                    title={t('history_empty_title')}
                    subtitle={t('history_empty_sub')}
                  />
                )
              }
              renderItem={({ item }) => (
                <JobCard job={item} onPress={() => openJob(item)} />
              )}
            />
          ) : view === 'loading' ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={c.primary} size="large" />
            </View>
          ) : view === 'error' ? (
            errorCard
          ) : (
            <FlatList
              data={visibleJobs}
              keyExtractor={(job) => String(job.id)}
              contentContainerStyle={{
                padding: 20,
                // Leave room for the tab bar AND the Android navigation bar.
                paddingBottom: TAB_HEIGHT + insets.bottom + 20,
                flexGrow: 1,
              }}
              showsVerticalScrollIndicator={false}
              onEndReachedThreshold={0.4}
              onEndReached={() => loadMore()}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refresh}
                  tintColor={c.primary}
                  colors={[c.primary]}
                />
              }
              ListEmptyComponent={
                // `view === 'empty'` is the fetched-empty case; the second
                // condition is a list the user emptied HIMSELF by removing
                // finished jobs — same "no jobs" state, never an error.
                view === 'empty' ||
                (visibleJobs.length === 0 && !searchActive) ? (
                  <EmptyState
                    icon="briefcase"
                    title={t('jobs_empty_title')}
                    subtitle={t('jobs_empty_hint')}
                    actionLabel={t('post_a_job')}
                    onAction={() => router.push('/job/post' as any)}
                  />
                ) : searchActive ? (
                  <EmptyState
                    icon="search"
                    title={t('jobs_search_empty_title')}
                    subtitle={t('jobs_search_empty_sub')}
                    actionLabel={t('jobs_search_clear')}
                    onAction={clearAll}
                  />
                ) : null
              }
              ListFooterComponent={footer()}
              renderItem={({ item, index }) => (
                <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 60).duration(350)}>
                  <JobCard
                    job={item}
                    onPress={() => openJob(item)}
                    onRemove={() => confirmRemoveJob(item)}
                    removing={removingJobId === item.id}
                  />
                </Animated.View>
              )}
            />
          )}

          {/* A short confirmation above the tab bar: removed-jobs feedback. */}
          {toast ? (
            <View
              pointerEvents="none"
              style={[
                styles.toast,
                {
                  backgroundColor: c.card,
                  borderColor: toast.tone === 'error' ? c.destructive : c.primary,
                  bottom: TAB_HEIGHT + insets.bottom + 12,
                },
              ]}
            >
              <Feather
                name={toast.tone === 'error' ? 'alert-circle' : 'check-circle'}
                size={14}
                color={toast.tone === 'error' ? c.destructive : c.primary}
              />
              <Text style={[styles.toastText, { color: c.text }]} numberOfLines={2}>
                {toast.text}
              </Text>
            </View>
          ) : null}

          <JobsSortSheet
            visible={sortSheetOpen}
            onClose={() => setSortSheetOpen(false)}
            value={sort}
            onChange={setSort}
            disabledKeys={distanceAvailable ? [] : ['distance']}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // White "Post a Job" pill on the green header (a green button would
  // disappear on green) — same action as before.
  postBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#FFF',
  },
  postBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },

  // Slim summary row below the header.
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  summaryChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    flex: 1,
  },
  resetLink: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  resultCount: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  allJobs: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    maxWidth: '100%',
  },
  activeChipText: { fontFamily: 'Manrope_500Medium', fontSize: 12, flexShrink: 1 },

  // Provider chip row (unchanged).
  filterBlock: { borderBottomWidth: 1, paddingVertical: 10, gap: 8 },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  chipText: { fontFamily: 'Manrope_500Medium', fontSize: 12 },

  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stateCard: {
    alignItems: 'center',
    gap: 10,
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    width: '100%',
  },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, textAlign: 'center' },
  stateText: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center' },
  retryBtn: { marginTop: 4, paddingHorizontal: 24, paddingVertical: 11, borderRadius: 22 },
  retryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: { fontFamily: 'Manrope_500Medium', fontSize: 12, flex: 1 },
  footer: { paddingVertical: 16, alignItems: 'center' },
  footerText: { fontFamily: 'Manrope_400Regular', fontSize: 12, textAlign: 'center' },
});

export default withTabPagerPage(JobsScreen, 2);
