import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import RemoteImage from '@/components/RemoteImage';

/**
 * THE card of the Home "offers" slot — one component for BOTH roles.
 *
 * The Client's Popular Services and the Pilot's job offers must look identical
 * (boss's item 2), so the visual language lives here once: 85×85 rounded
 * thumbnail, category chip, two-line title/description, a bold price line and an
 * optional muted meta line. A job has no photo, so it passes an icon instead of
 * a URI and gets the same box with the category glyph.
 *
 * Only fields the API actually sends are rendered; nothing is invented.
 */
export interface HomeOfferCardProps {
  title: string;
  description?: string | null;
  /** The category / request-type chip. */
  badge?: string | null;
  /** "€20.00/h – €40.00/h", "€120", or the job's bidding line. */
  price?: string | null;
  /** A second muted line (distance, date). */
  meta?: string | null;
  imageUri?: string | null;
  /** Glyph used when there is no picture (jobs, or a broken service image). */
  fallbackIcon?: React.ComponentProps<typeof RemoteImage>['fallbackIcon'];
  onPress: () => void;
  accessibilityLabel?: string;
}

export default function HomeOfferCard({
  title,
  description,
  badge,
  price,
  meta,
  imageUri,
  fallbackIcon = 'image',
  onPress,
  accessibilityLabel,
}: HomeOfferCardProps) {
  const { colors: c } = useTheme();

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: c.card }]}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
    >
      <RemoteImage
        uri={imageUri ?? undefined}
        style={styles.thumbWrap}
        fallbackIcon={fallbackIcon}
        fallbackIconSize={24}
        accessibilityLabel={title}
      />

      <View style={styles.body}>
        {badge ? (
          <View style={[styles.chip, { backgroundColor: c.primaryLight }]}>
            <Text style={[styles.chipText, { color: c.primary }]} numberOfLines={1}>
              {badge}
            </Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        {description ? (
          <Text style={[styles.desc, { color: c.mutedForeground }]} numberOfLines={2}>
            {description}
          </Text>
        ) : null}
        {price ? <Text style={[styles.price, { color: c.primary }]} numberOfLines={1}>{price}</Text> : null}
        {meta ? <Text style={[styles.meta, { color: c.mutedForeground }]} numberOfLines={1}>{meta}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: 16,
    marginBottom: 12,
    padding: 12,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  thumbWrap: { width: 85, height: 85, borderRadius: 12 },
  body: { flex: 1, paddingHorizontal: 12, gap: 3 },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  chipText: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  title: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  desc: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 17 },
  price: { fontFamily: 'Manrope_700Bold', fontSize: 13, marginTop: 2 },
  meta: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 1 },
});
