import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { cardBrandLabel, formatCardExpiry, maskCardNumber } from '@/lib/cardDisplay';

/**
 * Item 11 — the ONE way a saved card is displayed anywhere in the app.
 *
 * Accepts brand + last4 + expiry only; there is no prop for a full number, so
 * a caller cannot accidentally pass one. Raw PANs never reach this component
 * or the backend (the payment provider holds the token).
 */
export default function MaskedCard({
  brand,
  last4,
  expiry,
  compact = false,
}: {
  brand?: string | null;
  last4?: string | null;
  expiry?: string | null;
  compact?: boolean;
}) {
  const { colors: c } = useTheme();
  const exp = formatCardExpiry(expiry);
  return (
    <View
      style={[
        styles.row,
        compact && styles.rowCompact,
        { backgroundColor: c.muted, borderColor: c.border },
      ]}
      accessible
      accessibilityLabel={`${cardBrandLabel(brand)} ${maskCardNumber(last4)}${exp ? `, ${exp}` : ''}`}
    >
      <Feather name="credit-card" size={compact ? 14 : 16} color={c.primary} />
      <Text style={[styles.brand, { color: c.text }]}>{cardBrandLabel(brand)}</Text>
      <Text style={[styles.number, { color: c.text }]}>{maskCardNumber(last4)}</Text>
      {exp ? <Text style={[styles.expiry, { color: c.mutedForeground }]}>{exp}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowCompact: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  brand: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  number: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 13, letterSpacing: 0.5 },
  expiry: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
});
