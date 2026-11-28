/**
 * PayJobSummaryCard — "what am I paying for".
 *
 * The service title, the provider (avatar, name, rating), the chosen date and
 * slot, and the mock address. Everything comes from the service's
 * PaymentJobSummary; nothing is invented in the view.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';
import type { PaymentJobSummary } from '../types';
import { formatIsoDate } from '../utils/priceCalculator';

interface Props {
  job: PaymentJobSummary;
}

export default function PayJobSummaryCard({ job }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [photoFailed, setPhotoFailed] = useState(false);

  const initial = job.providerName.trim().charAt(0).toUpperCase() || '?';
  const showPhoto = !!job.providerAvatarUrl && !photoFailed;
  const title = t(job.serviceTitleKey as TranslationKey);

  const row = (icon: React.ComponentProps<typeof Feather>['name'], label: string, value: string) => (
    <View style={styles.row}>
      <Feather name={icon} size={14} color={c.mutedForeground} />
      <Text style={[styles.rowLabel, { color: c.mutedForeground }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: c.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.head}>
        {showPhoto ? (
          <Image
            source={{ uri: job.providerAvatarUrl as string }}
            style={styles.avatar}
            contentFit="cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: c.primaryLight }]}>
            <Text style={[styles.avatarInitial, { color: c.primary }]}>{initial}</Text>
          </View>
        )}
        <View style={styles.headText}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
            {title}
          </Text>
          <View style={styles.providerRow}>
            <Text style={[styles.provider, { color: c.mutedForeground }]} numberOfLines={1}>
              {job.providerName}
            </Text>
            {job.providerRating !== null ? (
              <>
                <Feather name="star" size={11} color={c.rating} />
                <Text style={[styles.rating, { color: c.mutedForeground }]}>
                  {job.providerRating.toFixed(1)}
                </Text>
              </>
            ) : null}
          </View>
        </View>
      </View>

      <View style={[styles.details, { borderTopColor: c.border }]}>
        {row('calendar', t('pay_when'), `${formatIsoDate(job.dateIso)} · ${job.timeSlot}`)}
        {row('map-pin', t('pay_address'), job.addressLine)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  headText: { flex: 1, gap: 3 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 15, lineHeight: 20 },
  providerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  provider: { fontFamily: 'Manrope_500Medium', fontSize: 12, maxWidth: '80%' },
  rating: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  details: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  rowLabel: { fontFamily: 'Manrope_400Regular', fontSize: 12, width: 96 },
  rowValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, flex: 1, lineHeight: 17 },
});
