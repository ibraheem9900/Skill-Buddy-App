/**
 * GlassCard — the app's ONE card surface (misleading name kept so every
 * existing call site and test keeps working).
 *
 * Cards are NOT glass: an OPAQUE theme surface, one thin 1px border in the
 * theme-appropriate soft colour, the shared CARD_RADIUS and a light shadow.
 *
 * WHY (Android rendering bug this fixes): a semi-transparent background under
 * `elevation` makes Android draw the shadow BEHIND the card, so the translucent
 * fill shows a grey ring around the edges and any nested view with a different
 * radius reads as a sharp-cornered rectangle inside the rounded card. Opaque
 * fill + matching radius on the ONE container + `overflow: 'hidden'` removes
 * both artefacts. There is deliberately no inner coloured layer per card, so
 * nothing can bleed past the corner.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { CARD_RADIUS } from './theme';

export type GlassVariant = 'surface' | 'elevated' | 'flat';

interface Props {
  children: React.ReactNode;
  variant?: GlassVariant;
  /** Kept for API compatibility; cards never blur. */
  blur?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

export default function GlassCard({
  children,
  variant = 'surface',
  style,
  contentStyle,
  testID,
  accessibilityLabel,
}: Props) {
  const c = useColors();

  const elevated = variant === 'elevated';
  const shadow =
    variant === 'flat'
      ? undefined
      : {
          shadowColor: c.shadowMd,
          shadowOpacity: 1,
          shadowRadius: elevated ? 12 : 8,
          shadowOffset: { width: 0, height: elevated ? 6 : 3 },
          elevation: elevated ? 5 : 2,
        };

  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.card,
        { backgroundColor: c.card, borderColor: c.border, borderRadius: CARD_RADIUS },
        shadow,
        style,
      ]}
    >
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
  },
});
