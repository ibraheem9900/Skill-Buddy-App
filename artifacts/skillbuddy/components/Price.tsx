/**
 * Price.tsx — the ONE way a price is rendered.
 *
 * Variants
 *   stacked : EUR big, points small underneath (service cards, headlines)
 *   inline  : "€30.00 · 300 pts" (job rows, summaries)
 *   compact : "€30.00 (300 pts)", for buttons and table/breakdown rows
 *
 * Money is integer cents here: the `amount` prop is a EUR string/number as the
 * API returns it, converted once by lib/pricePoints (never multiplied inline).
 * An unreadable amount renders nothing at all rather than "€NaN".
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { localeFor, priceParts } from '@/lib/pricePoints';

export type PriceVariant = 'stacked' | 'inline' | 'compact';

interface Props {
  /** EUR amount as the API returns it: "30.00", "30,00" or a number. */
  amount: string | number | null | undefined;
  variant?: PriceVariant;
  /** Suffix appended to both figures, e.g. "/h". */
  suffix?: string;
  /** Muted colour for secondary ledger rows. */
  muted?: boolean;
  /** Hide the points figure (e.g. a pure accounting line). */
  hidePoints?: boolean;
  /** Keep whole euros whole (`€30`), the way the bid cards already printed them. */
  trimCents?: boolean;
  align?: 'left' | 'right' | 'center';
}

export default function Price({
  amount,
  variant = 'inline',
  suffix = '',
  muted = false,
  hidePoints = false,
  trimCents = false,
  align = 'left',
}: Props) {
  const { colors: c } = useTheme();
  const { language } = useLanguage();
  const parts = priceParts(amount, localeFor(language), 'pts', { trimCents });
  if (!parts) return null;

  if (hidePoints) {
    return (
      <Text
        style={[
          variant === 'stacked' ? styles.stackedEuro : styles.inlineEuro,
          { color: muted ? c.mutedForeground : c.primary, textAlign: align },
        ]}
        numberOfLines={1}
      >
        {parts.euro}
        {suffix}
      </Text>
    );
  }

  if (variant === 'stacked') {
    return (
      <View style={[styles.stacked, align === 'right' && styles.alignEnd]}>
        <Text style={[styles.stackedEuro, { color: muted ? c.mutedForeground : c.primary }]} numberOfLines={1}>
          {parts.euro}
          {suffix}
        </Text>
        <Text style={[styles.pointsSmall, { color: c.mutedForeground }]} numberOfLines={1}>
          {parts.pointsLabel}
          {suffix}
        </Text>
      </View>
    );
  }

  if (variant === 'compact') {
    return (
      <Text style={[styles.compact, { color: muted ? c.mutedForeground : c.text, textAlign: align }]} numberOfLines={1}>
        {parts.euro}
        {suffix} ({parts.pointsLabel}
        {suffix})
      </Text>
    );
  }

  return (
    <Text style={[styles.inline, { color: muted ? c.mutedForeground : c.text, textAlign: align }]} numberOfLines={1}>
      <Text style={[styles.inlineEuro, { color: muted ? c.mutedForeground : c.primary }]}>
        {parts.euro}
        {suffix}
      </Text>
      <Text style={{ color: c.mutedForeground }}> · {parts.pointsLabel}{suffix}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  stacked: { gap: 1 },
  alignEnd: { alignItems: 'flex-end' },
  stackedEuro: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  pointsSmall: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  inline: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  inlineEuro: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
  compact: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
});
