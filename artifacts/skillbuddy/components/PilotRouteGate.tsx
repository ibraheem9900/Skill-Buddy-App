import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { usePilotGuard } from '@/hooks/usePilotGuard';

/**
 * PilotRouteGate — wraps a pilot-only screen.
 *
 * While the guard is undecided (auth or role loading, profile loading) it renders
 * only a spinner on the themed background: the pilot content never mounts, so no
 * pilot request is made and nothing flashes. A non-pilot is redirected by the
 * guard and never sees the wrapped screen at all.
 *
 * `enabled={false}` (the client branch of a dual-role screen) renders immediately.
 */
export default function PilotRouteGate({
  children,
  enabled = true,
  redirectTo = '/(tabs)',
}: {
  children: React.ReactNode;
  enabled?: boolean;
  redirectTo?: string;
}) {
  const { colors: c } = useTheme();
  const { ready } = usePilotGuard({ enabled, redirectTo });

  if (!ready) {
    return (
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
