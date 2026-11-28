import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import BackButton from '@/components/BackButton';
import MediaViewer, { type MediaViewerItem } from '@/components/MediaViewer';
import ReviewCard from '@/components/ReviewCard';
import EmptyState from '@/components/EmptyState';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useFeedbackOptions } from '@/hooks/useFeedbackOptions';
import { useClientReviews } from '@/hooks/useClientReviews';
import useJobClientProfile from '@/hooks/useJobClientProfile';
import { reviewContext } from '@/lib/reviews';
import {
  clientDisplayName,
  clientInitial,
  clientStats,
  memberSinceLabel,
  ratingLabel,
} from '@/lib/clientPublicProfile';

/**
 * Item 12 — the full "Client profile" screen opened from ClientProfileCard.
 *
 * The header block comes from GET /jobs/{id}/client-profile (public-safe fields
 * only); the list is GET /clients/{client_id}/reviews with real limit/offset
 * pagination (useReviewsPage: pull-to-refresh, load-more, end-of-list).
 *
 * NOTHING IS SHOWN WHEN THE ENDPOINT IS ABSENT: on 404/403 the screen states
 * that the client profile is not available, with no placeholder card and no
 * retry loop (a 404 is not a transient error).
 */
export default function JobClientProfileScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();

  const jobId = id && /^\d+$/.test(id) ? Number(id) : null;
  const { status, profile } = useJobClientProfile(jobId);
  const clientId = typeof profile?.client_id === 'number' ? profile.client_id : null;

  const { reviews, loading, loadingMore, refreshing, hasMore, loadMore, refetch, status: reviewsStatus } =
    useClientReviews(clientId);

  const options = useFeedbackOptions(reviewContext('PROVIDER'));
  const optionLookup = useMemo(
    () => new Map(options.options.map((option) => [option.id, option.label])),
    [options.options]
  );
  const [viewer, setViewer] = useState<{ items: MediaViewerItem[]; index: number } | null>(null);
  const openMedia = useCallback((items: MediaViewerItem[], index: number) => {
    setViewer({ items, index });
  }, []);

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: c.border }]}>
      <BackButton onPress={() => router.back()} />
      <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
        {t('client_profile_title')}
      </Text>
      <View style={{ width: 40 }} />
    </View>
  );

  if (jobId === null || status === 'unavailable') {
    return (
      <View style={[styles.root, { backgroundColor: c.background }]}>
        {header}
        <View style={styles.stateWrap}>
          <Feather name="user-x" size={26} color={c.mutedForeground} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('client_profile_unavailable_title')}</Text>
          <Text style={[styles.stateBody, { color: c.mutedForeground }]}>
            {t('client_profile_unavailable_body')}
          </Text>
        </View>
      </View>
    );
  }

  const stats = clientStats(profile);
  const rating = ratingLabel(profile);
  const since = memberSinceLabel(profile?.member_since, language);

  const headerBlock = (
    <View style={{ gap: 14, paddingBottom: 6 }}>
      <View style={[styles.identity, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={[styles.avatar, { backgroundColor: c.primaryLight }]}>
          <Text style={[styles.avatarText, { color: c.primary }]}>
            {clientInitial(profile)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {clientDisplayName(profile)}
          </Text>
          {since ? (
            <Text style={[styles.since, { color: c.mutedForeground }]}>
              {t('client_card_member_since', { date: since })}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.statValue, { color: c.text }]}>{rating ?? '—'}</Text>
          <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{t('client_card_rating')}</Text>
        </View>
        {stats
          .filter((stat) => stat.key !== 'rating')
          .map((stat) => (
            <View key={stat.key} style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.statValue, { color: c.text }]}>{stat.value}</Text>
              <Text style={[styles.statLabel, { color: c.mutedForeground }]}>
                {t(
                  stat.key === 'jobs'
                    ? 'client_card_jobs'
                    : stat.key === 'reviews'
                      ? 'client_card_reviews'
                      : 'client_card_credibility'
                )}
              </Text>
            </View>
          ))}
      </View>

      <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{t('client_profile_reviews')}</Text>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {header}
      <FlatList
        data={reviews}
        keyExtractor={(review) => String(review.id)}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 30, gap: 10 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={headerBlock}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refetch('refresh')}
            tintColor={c.primary}
            colors={[c.primary]}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasMore) void loadMore();
        }}
        ListEmptyComponent={
          loading ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={c.primary} />
            </View>
          ) : reviewsStatus === 'error' ? (
            <TouchableOpacity
              style={[styles.inlineError, { borderColor: c.destructive }]}
              onPress={() => void refetch('retry')}
              accessibilityRole="button"
            >
              <Feather name="alert-circle" size={14} color={c.destructive} />
              <Text style={[styles.stateBody, { color: c.destructive, flex: 1 }]}>
                {t('client_profile_reviews_error')}
              </Text>
            </TouchableOpacity>
          ) : (
            <EmptyState
              icon="star"
              title={t('client_profile_no_reviews')}
              subtitle={t('client_profile_no_reviews_sub')}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: 14, alignItems: 'center' }}>
              <ActivityIndicator color={c.primary} />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <ReviewCard
            review={item}
            viewerSide="PROVIDER"
            variant="public"
            title={t('fb_rev_reviewer_pilot')}
            optionLookup={optionLookup}
            onOpenMedia={openMedia}
          />
        )}
      />

      <MediaViewer
        visible={viewer !== null}
        items={viewer?.items ?? []}
        initialIndex={viewer?.index ?? 0}
        onClose={() => setViewer(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 17 },
  stateWrap: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center', gap: 8 },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 15, textAlign: 'center' },
  stateBody: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Manrope_700Bold', fontSize: 19 },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  since: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', gap: 2 },
  statValue: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  statLabel: { fontFamily: 'Manrope_400Regular', fontSize: 9.5, textAlign: 'center' },
  sectionTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  inlineError: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12 },
});
