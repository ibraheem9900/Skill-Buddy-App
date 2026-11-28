/**
 * PayMethodRow — one selectable payment method (Card, Google Pay, Apple Pay,
 * Bank Transfer, Credit points, or a saved card inside the Card group).
 *
 * A row that cannot be used is disabled and explains why (e.g. "Insufficient
 * credit points"), so a disabled control is never a dead end.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import MaskedCard from '@/components/MaskedCard';

interface Props {
  label: string;
  sublabel?: string | null;
  /** Shown instead of the sublabel when the row is disabled. */
  reason?: string | null;
  icon?: React.ComponentProps<typeof Feather>['name'];
  /** Brand text chip (Visa / Mastercard) instead of a Feather icon. */
  brandChip?: string | null;
  /**
   * A saved card rendered through the ONE shared MaskedCard (brand + last4 +
   * expiry only). When present it replaces the brand chip and the label, so no
   * row can invent its own card formatting.
   */
  maskedCard?: { brand?: string | null; last4?: string | null; expiry?: string | null } | null;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** Right-hand extra content (e.g. the expiry of a saved card). */
  trailing?: React.ReactNode;
}

export default function PayMethodRow({
  label,
  sublabel,
  reason,
  icon = 'credit-card',
  brandChip,
  maskedCard,
  selected,
  disabled = false,
  onPress,
  trailing,
}: Props) {
  const { colors: c } = useTheme();

  return (
    <TouchableOpacity
      style={[styles.row, { borderColor: c.border, backgroundColor: c.card }, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
    >
      <View
        style={[
          styles.radio,
          { borderColor: selected && !disabled ? c.primary : c.border },
        ]}
      >
        {selected && !disabled ? <View style={[styles.dot, { backgroundColor: c.primary }]} /> : null}
      </View>

      {brandChip ? (
        <View style={[styles.brand, { backgroundColor: c.muted, borderColor: c.border }]}>
          <Text style={[styles.brandText, { color: c.text }]} numberOfLines={1}>
            {brandChip}
          </Text>
        </View>
      ) : (
        <Feather name={icon} size={18} color={disabled ? c.mutedForeground : c.primary} />
      )}

      <View style={styles.body}>
        {maskedCard ? (
          <MaskedCard
            brand={maskedCard.brand}
            last4={maskedCard.last4}
            expiry={maskedCard.expiry}
            compact
          />
        ) : (
          <Text
            style={[styles.label, { color: disabled ? c.mutedForeground : c.text }]}
            numberOfLines={2}
          >
            {label}
          </Text>
        )}
        {disabled && reason ? (
          <Text style={[styles.reason, { color: c.mutedStrong }]} numberOfLines={2}>
            {reason}
          </Text>
        ) : sublabel ? (
          <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={2}>
            {sublabel}
          </Text>
        ) : null}
      </View>

      {trailing ?? null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  disabled: { opacity: 0.6 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  brand: {
    minWidth: 46,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
  },
  brandText: { fontFamily: 'Manrope_700Bold', fontSize: 9 },
  body: { flex: 1, gap: 2 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  sub: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  reason: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
});
