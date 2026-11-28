import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import useJobClientProfile from '@/hooks/useJobClientProfile';
import {
  clientDisplayName,
  clientInitial,
  clientProfileRoute,
  clientStats,
  memberSinceLabel,
  ratingLabel,
} from '@/lib/clientPublicProfile';

/**
 * Item 12 — the "Client" card on a pilot's job details and place-bid screens.
 *
 * Rendered ONLY when GET /jobs/{id}/client-profile returns a usable card. On
 * 404 (endpoint not deployed yet) or 403 (not this pilot's job) it returns
 * null, so no placeholder name, rating or count ever appears.
 */
export default function ClientProfileCard({
  jobId,
  style,
}: {
  jobId: number | null;
  style?: object;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const { status, profile } = useJobClientProfile(jobId);

  if (status !== 'ready' || !profile) return null;

  const name = clientDisplayName(profile);
  const since = memberSinceLabel(profile.member_since, 'en');
  const rating = ratingLabel(profile);
  const stats = clientStats(profile);
  const route = clientProfileRoute(jobId, profile.client_id);

  const open = () => {
    if (route) router.push(route as any);
  };

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }, style]}>
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: c.primaryLight }]}>
          <Text style={[styles.avatarText, { color: c.primary }]}>{clientInitial(profile)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: c.mutedForeground }]}>{t('client_card_title')}</Text>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{name}</Text>
          {since ? (
            <Text style={[styles.since, { color: c.mutedForeground }]}>
              {t('client_card_member_since', { date: since })}
            </Text>
          ) : null}
        </View>
        {route ? (
          <TouchableOpacity
            onPress={open}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('client_card_open')}
          >
            <Feather name="chevron-right" size={18} color={c.mutedForeground} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: c.text }]}>
            {rating ?? t('client_card_no_rating')}
          </Text>
          <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{t('client_card_rating')}</Text>
        </View>
        {stats
          .filter((stat) => stat.key !== 'rating')
          .map((stat) => (
            <View key={stat.key} style={styles.stat}>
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

      {route ? (
        <TouchableOpacity
          style={[styles.cta, { borderColor: c.primary }]}
          onPress={open}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={[styles.ctaText, { color: c.primary }]}>{t('client_card_open')}</Text>
          <Feather name="arrow-right" size={14} color={c.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Manrope_700Bold', fontSize: 17 },
  label: { fontFamily: 'Manrope_500Medium', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.6 },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginTop: 1 },
  since: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 1 },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  stat: { minWidth: 54 },
  statValue: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  statLabel: { fontFamily: 'Manrope_400Regular', fontSize: 10.5, marginTop: 1 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
  },
  ctaText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12.5 },
});
