/**
 * SafeScreen — the shared safe-area wrapper for full-screen surfaces.
 *
 * The project had no reusable screen wrapper, so every full-bleed screen was
 * re-deriving its padding. `useSafeAreaSpacing()` returns the two numbers the
 * screens actually need: a top inset with breathing room below the status bar,
 * and a bottom inset that never drops below 16 px plus extra spacing, so
 * content cannot sit under the Android 3-button or gesture navigation bar.
 *
 * `background` paints the shared glass scenery (gradient + soft blobs) behind
 * the content; pass false for screens that already paint their own.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenBottomPadding, screenTopPadding, tabBarHeight } from '@/lib/uiLayout';
import GlassBackdrop from '@/components/ui/GlassBackdrop';

/** Minimum bottom breathing room when the device reports a tiny inset. */
export const MIN_BOTTOM_INSET = 16;

export function useSafeAreaSpacing() {
  const insets = useSafeAreaInsets();
  return {
    /** Back buttons / headings start just below the status bar. */
    top: screenTopPadding(insets.top),
    /** Footer links clear the system navigation area. */
    bottom: Math.max(insets.bottom, MIN_BOTTOM_INSET) + 16,
  };
}

/** Bottom padding a tab screen's scroll content needs to clear the glass bar. */
export function useTabScreenPadding(extra = 0) {
  const insets = useSafeAreaInsets();
  return screenBottomPadding(insets.bottom, extra);
}

/** Height of the glass tab bar on this device. */
export function useTabBarHeight() {
  const insets = useSafeAreaInsets();
  return tabBarHeight(insets.bottom);
}

export default function SafeScreen({
  style,
  background = true,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  /** Paint the gradient + blob scenery. Defaults to true. */
  background?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.root, style]}>
      {background ? <GlassBackdrop /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
