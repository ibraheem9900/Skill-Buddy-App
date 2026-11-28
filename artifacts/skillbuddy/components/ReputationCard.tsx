import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import {
  buildReputationView,
  type ReputationProfile,
} from '@/lib/reputation';

/**
 * "Your reputation" — Pilot profile only, directly UNDER the stats card.
 *
 * Three items side by side, in the SAME card styling as the stats card:
 *   Rating      star icon + 4.8 (+ "26 reviews" when the API sends a count)
 *   Badges      badge icon + count (+ tier when the API sends one)
 *   Credibility shield icon + score
 *
 * The data is the real GET /api/v1/providers/profile response. A missing value
 * is "—" and "No rating yet" — never a made-up number. Tapping the card opens a
 * small FADE-IN sheet that explains each item in one line.
 */
export default function ReputationCard({
  profile,
  loading,
}: {
  profile: ReputationProfile | null | undefined;
  loading?: boolean;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const view = buildReputationView(profile);

  const items = [
    {
      key: 'rating',
      icon: 'star' as const,
      label: t('rep_rating'),
      value: view.rating ?? t('rep_no_rating'),
      sub: view.reviews ? t('rep_reviews', { n: view.reviews }) : null,
    },
    {
      key: 'badges',
      icon: 'badge-account-horizontal-outline' as const,
      label: t('rep_badges'),
      value: view.badges,
      sub: view.badgeTier,
    },
    {
      key: 'credibility',
      icon: 'shield-check-outline' as const,
      label: t('rep_credibility'),
      value: view.credibility,
      sub: null,
    },
  ];

  return (
    <>
      <TouchableOpacity
        style={[styles.card, { backgroundColor: c.card, shadowColor: '#000' }]}
        onPress={() => setOpen(true)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t('rep_title')}
      >
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: c.text }]}>{t('rep_title')}</Text>
          <Feather name="info" size={14} color={c.mutedForeground} />
        </View>
        <View style={styles.row}>
          {items.map((item, index) => (
            <View
              key={item.key}
              style={[styles.item, index < items.length - 1 && { borderRightWidth: 1, borderRightColor: c.border }]}
            >
              <MaterialCommunityIcons name={item.icon} size={16} color={c.primary} />
              {loading ? (
                <View style={[styles.skeleton, { backgroundColor: c.muted }]} />
              ) : (
                <Text
                  style={[
                    styles.value,
                    { color: item.key === 'rating' && !view.rating ? c.mutedForeground : c.primary },
                  ]}
                  numberOfLines={1}
                >
                  {item.value}
                </Text>
              )}
              <Text style={[styles.label, { color: c.mutedForeground }]} numberOfLines={1}>
                {item.label}
              </Text>
              {!loading && item.sub ? (
                <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={1}>
                  {item.sub}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: c.card }]}>
            <Text style={[styles.sheetTitle, { color: c.text }]}>{t('rep_title')}</Text>
            {[
              { icon: 'star' as const, title: t('rep_rating'), body: t('rep_rating_explain') },
              { icon: 'badge-account-horizontal-outline' as const, title: t('rep_badges'), body: t('rep_badges_explain') },
              { icon: 'shield-check-outline' as const, title: t('rep_credibility'), body: t('rep_credibility_explain') },
            ].map((entry) => (
              <View key={entry.title} style={styles.sheetRow}>
                <MaterialCommunityIcons name={entry.icon} size={18} color={c.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sheetRowTitle, { color: c.text }]}>{entry.title}</Text>
                  <Text style={[styles.sheetRowBody, { color: c.mutedForeground }]}>{entry.body}</Text>
                </View>
              </View>
            ))}
            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: c.primary }]}
              onPress={() => setOpen(false)}
            >
              <Text style={[styles.closeText, { color: c.primaryForeground }]}>{t('rep_close')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  row: { flexDirection: 'row' },
  item: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  value: { fontFamily: 'Manrope_700Bold', fontSize: 15, marginTop: 2 },
  label: { fontFamily: 'Manrope_400Regular', fontSize: 10, textAlign: 'center' },
  sub: { fontFamily: 'Manrope_400Regular', fontSize: 9, textAlign: 'center' },
  skeleton: { width: 34, height: 16, borderRadius: 6, marginTop: 3 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { width: '100%', borderRadius: 20, padding: 20, gap: 14 },
  sheetTitle: { fontFamily: 'Manrope_700Bold', fontSize: 17, marginBottom: 2 },
  sheetRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  sheetRowTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  sheetRowBody: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 17, marginTop: 2 },
  closeBtn: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  closeText: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
});
