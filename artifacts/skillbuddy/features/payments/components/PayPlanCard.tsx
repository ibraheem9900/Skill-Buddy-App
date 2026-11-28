/**
 * PayPlanCard — one of the three plans, radio style.
 *
 * A plan that is not applicable is GREYED OUT and not selectable, and shows the
 * exact "Not Applicable — …" sentence the specification requires (translated,
 * with the English source kept verbatim in context/translations/en.ts).
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, type TranslationKey } from '@/context/LanguageContext';

interface Props {
  titleKey: string;
  subtitleKey: string;
  selected: boolean;
  available: boolean;
  /** The exact message key shown when the plan is not applicable. */
  reasonKey: string | null;
  onPress: () => void;
}

export default function PayPlanCard({
  titleKey,
  subtitleKey,
  selected,
  available,
  reasonKey,
  onPress,
}: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const borderColor = selected && available ? c.primary : c.border;
  const opacity = available ? 1 : 0.55;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          backgroundColor: selected && available ? c.primaryLight : c.card,
          borderColor,
          borderWidth: selected && available ? 2 : 1,
        },
      ]}
      onPress={onPress}
      disabled={!available}
      activeOpacity={0.85}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !available }}
      accessibilityLabel={t(titleKey as TranslationKey)}
    >
      <View style={[styles.radio, { borderColor: selected && available ? c.primary : c.border }]}>
        {selected && available ? <View style={[styles.dot, { backgroundColor: c.primary }]} /> : null}
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text
            style={[
              styles.title,
              { color: available ? c.text : c.mutedForeground },
              !available && styles.locked,
            ]}
            numberOfLines={2}
          >
            {t(titleKey as TranslationKey)}
          </Text>
          {!available ? <Feather name="lock" size={13} color={c.mutedForeground} /> : null}
        </View>
        <Text
          style={[styles.subtitle, { color: c.mutedForeground }, !available && styles.locked]}
          numberOfLines={2}
        >
          {t(subtitleKey as TranslationKey)}
        </Text>
        {!available && reasonKey ? (
          <Text style={[styles.reason, { color: c.mutedStrong }]} numberOfLines={3}>
            {t(reasonKey as TranslationKey)}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 14,
    padding: 14,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  body: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 14, flexShrink: 1 },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 16 },
  reason: { fontFamily: 'Manrope_500Medium', fontSize: 11, lineHeight: 15, marginTop: 4 },
  locked: { textDecorationLine: 'none' },
});
