/**
 * GlassCard — the app's card surface.
 *
 * `variant="surface"` (default) is the one card per screen that sits on real
 * blur. Lists inside a screen must use `flat` (translucent fill, border and
 * shadow, no BlurView) so a long list never pays for per-row blur on Android.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useColors } from '@/hooks/useColors';
import { useGlass, GLASS_RADIUS } from './theme';

export type GlassVariant = 'surface' | 'elevated' | 'flat';

interface Props {
  children: React.ReactNode;
  variant?: GlassVariant;
  /** Real blur. Off by default for rows; pass true for headers/heroes/sheets. */
  blur?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

export default function GlassCard({
  children,
  variant = 'surface',
  blur = false,
  style,
  contentStyle,
  testID,
  accessibilityLabel,
}: Props) {
  const g = useGlass();
  const c = useColors();

  const fill =
    variant === 'elevated' ? g.elevatedFill : variant === 'flat' ? g.flatFill : g.cardFill;
  const radius = GLASS_RADIUS;
  const shadow =
    variant === 'flat'
      ? undefined
      : {
          shadowColor: c.shadowMd,
          shadowOpacity: 1,
          shadowRadius: variant === 'elevated' ? 16 : 12,
          shadowOffset: { width: 0, height: variant === 'elevated' ? 8 : 5 },
          elevation: variant === 'elevated' ? 6 : 3,
        };

  return (
    <View style={[styles.shadow, shadow, style]} testID={testID} accessibilityLabel={accessibilityLabel}>
      {blur ? (
        <BlurView
          intensity={g.blurIntensity}
          tint={g.blurTint}
          style={[styles.card, { borderColor: g.border, borderRadius: radius }]}
          {...g.androidBlur}
        >
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: fill }]}
          />
          <View
            pointerEvents="none"
            style={[styles.highlight, { backgroundColor: g.highlight }]}
          />
          <View style={contentStyle}>{children}</View>
        </BlurView>
      ) : (
        <View
          style={[
            styles.card,
            {
              backgroundColor: fill,
              borderColor: g.border,
              borderRadius: radius,
            },
            contentStyle,
          ]}
        >
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { borderRadius: GLASS_RADIUS },
  card: { borderWidth: 1, overflow: 'hidden' },
  highlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, opacity: 0.9 },
});
