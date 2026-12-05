/**
 * SafeScreen — the shared safe-area wrapper for full-screen surfaces.
 *
 * The project had no reusable screen wrapper, so every full-bleed screen was
 * re-deriving its padding. `useSafeAreaSpacing()` returns the two numbers the
 * screens actually need: a top inset with breathing room below the status bar,
 * and a bottom inset that never drops below 16 px plus extra spacing, so
 * content cannot sit under the Android 3-button or gesture navigation bar.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Minimum bottom breathing room when the device reports a tiny inset. */
export const MIN_BOTTOM_INSET = 16;

export function useSafeAreaSpacing() {
  const insets = useSafeAreaInsets();
  return {
    /** Back buttons / headings start just below the status bar. */
    top: insets.top + 8,
    /** Footer links clear the system navigation area. */
    bottom: Math.max(insets.bottom, MIN_BOTTOM_INSET) + 16,
  };
}

export default function SafeScreen({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return <View style={[styles.root, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
