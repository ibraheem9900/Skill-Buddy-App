/**
 * The button family.
 *
 * Every button is a PressableScale (spring press, reduce-motion aware), keeps a
 * 44 px minimum height and reports its busy/disabled state to accessibility.
 * Primary uses the brand green from the theme tokens — never a literal colour.
 */
import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import PressableScale from '@/components/PressableScale';
import { useColors } from '@/hooks/useColors';
import { MIN_TOUCH_TARGET } from '@/lib/uiLayout';
import { useGlass } from './theme';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

interface ButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: FeatherName;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  /** Placeholder for a brand mark (Google / Apple) shown before the label. */
  leading?: React.ReactNode;
}

/** Full-width brand-green action. Shows a spinner and blocks a double tap. */
export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  icon,
  style,
  testID,
  accessibilityLabel,
  leading,
}: ButtonProps) {
  const c = useColors();
  const inactive = disabled || loading;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      style={[
        styles.base,
        {
          backgroundColor: inactive ? c.primaryDark : c.primary,
          opacity: disabled && !loading ? 0.6 : 1,
        },
        style,
      ]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
    >
      {loading ? (
        <ActivityIndicator color={c.primaryForeground} size="small" />
      ) : (
        <View style={styles.row}>
          {leading ?? (icon ? <Feather name={icon} size={18} color={c.primaryForeground} /> : null)}
          <Text style={[styles.primaryText, { color: c.primaryForeground }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

/** Translucent glass action for the secondary path (social, cancel, retry). */
export function SecondaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  icon,
  style,
  testID,
  accessibilityLabel,
  leading,
}: ButtonProps) {
  const c = useColors();
  const g = useGlass();
  const inactive = disabled || loading;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      style={[
        styles.base,
        styles.secondary,
        {
          backgroundColor: g.social,
          borderColor: g.border,
          shadowColor: c.shadow,
          opacity: disabled ? 0.6 : 1,
        },
        style,
      ]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
    >
      {loading ? (
        <ActivityIndicator color={c.text} size="small" />
      ) : (
        <View style={styles.row}>
          {leading ?? (icon ? <Feather name={icon} size={18} color={c.text} /> : null)}
          <Text style={[styles.secondaryText, { color: c.text }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

export const GlassButton = SecondaryButton;

/** Round glass icon button — always at least 44×44. */
export function IconButton({
  icon,
  onPress,
  size = MIN_TOUCH_TARGET,
  accessibilityLabel,
  disabled = false,
  style,
  testID,
}: {
  icon: FeatherName;
  onPress: () => void;
  size?: number;
  accessibilityLabel: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const c = useColors();
  const g = useGlass();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      containerStyle={styles.iconContainer}
      style={[
        styles.icon,
        {
          width: Math.max(size, MIN_TOUCH_TARGET),
          height: Math.max(size, MIN_TOUCH_TARGET),
          borderRadius: Math.max(size, MIN_TOUCH_TARGET) / 2,
          backgroundColor: g.social,
          borderColor: g.border,
          shadowColor: c.shadowMd,
        },
        style,
      ]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
    >
      <Feather name={icon} size={20} color={c.text} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: { borderWidth: 1, shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  primaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 16 },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  iconContainer: { alignSelf: 'flex-start' },
  icon: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
});
