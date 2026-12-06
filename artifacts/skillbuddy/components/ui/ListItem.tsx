/**
 * List surfaces: ListItem, Chip and Badge.
 *
 * Rows are `flat` glass — translucent fill, 1 px border and a soft shadow but NO
 * blur, so long lists (jobs, bids, chat, notifications, wallet) stay cheap on
 * Android. Every row is a PressableScale with a 44 px minimum height.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import PressableScale from '@/components/PressableScale';
import { useColors } from '@/hooks/useColors';
import { MIN_TOUCH_TARGET } from '@/lib/uiLayout';
import GlassCard from './GlassCard';

interface ListItemProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ListItem({
  title,
  subtitle,
  left,
  right,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  style,
}: ListItemProps) {
  const c = useColors();
  const body = (
    <View style={styles.row}>
      {left ? <View style={styles.left}>{left}</View> : null}
      <View style={styles.textCol}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: c.mutedForeground }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
      {onPress ? <Feather name="chevron-right" size={18} color={c.mutedForeground} /> : null}
    </View>
  );

  return (
    <GlassCard variant="flat" contentStyle={styles.card} style={style}>
      {onPress ? (
        <PressableScale
          onPress={onPress}
          disabled={disabled}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? title}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled }}
        >
          {body}
        </PressableScale>
      ) : (
        <View testID={testID} accessibilityLabel={accessibilityLabel ?? title}>
          {body}
        </View>
      )}
    </GlassCard>
  );
}

export type ChipTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const TONES: Record<ChipTone, { bg: string; fg: string; border: string }> = {
  neutral: { bg: 'rgba(127,127,127,0.10)', fg: '', border: 'rgba(127,127,127,0.24)' },
  primary: { bg: 'rgba(43,121,92,0.12)', fg: '', border: 'rgba(43,121,92,0.28)' },
  success: { bg: 'rgba(39,174,96,0.12)', fg: '', border: 'rgba(39,174,96,0.28)' },
  warning: { bg: 'rgba(243,156,18,0.14)', fg: '', border: 'rgba(243,156,18,0.32)' },
  danger: { bg: 'rgba(231,76,60,0.12)', fg: '', border: 'rgba(231,76,60,0.28)' },
};

export function Chip({
  label,
  tone = 'neutral',
  style,
}: {
  label: string;
  tone?: ChipTone;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const palette = TONES[tone];
  const fg =
    tone === 'primary'
      ? c.primary
      : tone === 'success'
        ? c.success
        : tone === 'warning'
          ? c.urgentText
          : tone === 'danger'
            ? c.destructive
            : c.mutedStrong;
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      <Text style={[styles.chipText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Badge({
  count,
  label,
  style,
}: {
  count?: number;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const text = label ?? (count && count > 99 ? '99+' : count ? String(count) : '');
  if (!text) return null;
  return (
    <View style={[styles.badge, { backgroundColor: c.destructive }, style]}>
      <Text style={[styles.badgeText, { color: c.destructiveForeground }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: MIN_TOUCH_TARGET + 12,
    paddingVertical: 10,
  },
  left: { alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1, gap: 2 },
  title: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, lineHeight: 17 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  chipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: 'Manrope_700Bold', fontSize: 10 },
});
