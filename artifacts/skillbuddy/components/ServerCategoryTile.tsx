import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import RemoteImage from '@/components/RemoteImage';
import type { CategoryResponse } from '@/types';

/**
 * Server category tile — the app-wide rendering for a REAL category from
 * GET /api/v1/categories. Extracted from the categories screen so Home and the
 * categories grid share one component after the local CategoryItem grid was
 * removed with the mock data.
 *
 * ICON: the schema's icon_url is OPTIONAL (required: ['id','name']) and may
 * 404, so the shared RemoteImage box handles it — loader while it loads,
 * tap-to-retry (or a glyph when there is no URL) when it fails. DESCRIPTION is
 * consumed via the accessibility label; the name is the server's own string.
 */
export default function ServerCategoryTile({
  category,
  onPress,
}: {
  category: CategoryResponse;
  /** Override the destination (the Pilot's Home opens the jobs feed). */
  onPress?: () => void;
}) {
  const router = useRouter();
  const { colors: c } = useTheme();
  const { tCat } = useLanguage();
  // Known category ids have app translations; an unknown server category keeps
  // its own name as the documented English fallback.
  const label = tCat(String(category.id)) || category.name;

  return (
    <TouchableOpacity
      style={styles.tile}
      activeOpacity={0.85}
      onPress={
        onPress ??
        // Task 4: open the Services TAB with this category applied (no
        // standalone category page). The nonce re-applies the filter.
        (() =>
          router.navigate({
            pathname: '/(tabs)/services',
            params: { categoryId: String(category.id), ts: String(Date.now()) },
          } as any))
      }
      accessibilityLabel={category.description ? `${label}. ${category.description}` : label}
    >
      <View style={[styles.tileCircle, { backgroundColor: c.muted }]}>
        <RemoteImage
          uri={category.icon_url}
          style={styles.tileImage}
          contentFit="contain"
          backgroundColor="transparent"
          fallbackIcon="grid"
          fallbackIconSize={26}
          accessibilityLabel={label}
        />
      </View>
      <Text style={[styles.tileLabel, { color: c.text }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', gap: 8, width: 72 },
  tileCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileImage: { width: 34, height: 34, borderRadius: 0 },

  tileLabel: { fontFamily: 'Manrope_500Medium', fontSize: 13, textAlign: 'center' },
});
