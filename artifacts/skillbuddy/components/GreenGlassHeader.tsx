/**
 * GreenGlassHeader — the ONE rich-green "fluted glass" surface behind every tab
 * header (Home, Services, Jobs, Inbox, Profile).
 *
 * Why it looks the way it does:
 *   • BASE is the brand green at ~95% opacity, so the screen behind can never
 *     wash the header out to pale grey (the previous translucent header did).
 *   • FLUTES are plain Views — alternating light/dark 1-2px vertical stripes —
 *     which is the reeded-glass look, with no image asset.
 *   • HIGHLIGHTS are two soft, very blurred green orbs plus a vertical
 *     white→transparent→black gradient: the lighter frosted bands and the
 *     darker edges from the reference.
 *   • EDGE is a 1px lighter line at the bottom, and the bar keeps its rounded
 *     bottom corners and extends behind the status bar.
 *
 * No BlurView is used here on purpose: the app has ONE blur target behind the
 * page (see components/ui/GlassBlur.tsx), and blurring that target through a
 * ~95% opaque green bar produces no visible frost — it only costs a native
 * pass per header. The frosted look is therefore built from gradients.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Rounded bottom corners; matches the header's previous 22. */
  bottomRadius?: number;
  /**
   * Light status-bar icons while this screen is focused. Tab screens stay
   * mounted in the pager, so a permanently-mounted StatusBar would leak onto
   * the neighbouring tab — hence the focus gate.
   */
  manageStatusBar?: boolean;
}

const FLUTE_COUNT = 46;

export default function GreenGlassHeader({
  children,
  style,
  bottomRadius = 22,
  manageStatusBar = true,
}: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [focused, setFocused] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  const flutes = useMemo(() => Array.from({ length: FLUTE_COUNT }, (_, i) => i), []);

  return (
    <>
      {manageStatusBar && focused ? <StatusBar style="light" /> : null}
      <View
        style={[
          styles.root,
          {
            // Deep green in dark mode, brand green in light — GREEN in both.
            backgroundColor: isDark ? 'rgba(9, 46, 34, 0.96)' : 'rgba(43, 121, 92, 0.95)',
            borderBottomLeftRadius: bottomRadius,
            borderBottomRightRadius: bottomRadius,
          },
          style,
        ]}
      >
        {/* Reeded glass: fine vertical ribs. */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fluteRow]}>
          {flutes.map((i) => (
            <View
              key={i}
              style={[
                styles.flute,
                {
                  backgroundColor:
                    i % 2 === 0 ? 'rgba(255, 255, 255, 0.055)' : 'rgba(0, 0, 0, 0.06)',
                },
              ]}
            />
          ))}
        </View>

        {/* Vertical frost: bright at the top, shaded at the bottom edge. */}
        <LinearGradient
          pointerEvents="none"
          colors={
            isDark
              ? ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.02)', 'rgba(0,0,0,0.30)']
              : ['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.20)']
          }
          locations={[0, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />

        {/* Soft light-green blurred highlights. */}
        <View
          pointerEvents="none"
          style={[
            styles.orb,
            styles.orbA,
            { backgroundColor: isDark ? 'rgba(77,191,173,0.20)' : 'rgba(219,247,234,0.30)' },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.orb,
            styles.orbB,
            { backgroundColor: isDark ? 'rgba(77,191,173,0.13)' : 'rgba(224,249,237,0.22)' },
          ]}
        />

        {/* Darker green edges, lighter centre — the rounded-glass falloff. */}
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(0,0,0,0.26)',
            'rgba(0,0,0,0)',
            'rgba(0,0,0,0)',
            'rgba(0,0,0,0.22)',
          ]}
          locations={[0, 0.14, 0.86, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />

        {children}

        {/* Thin lighter edge line where the glass ends. */}
        <View pointerEvents="none" style={styles.edge} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  fluteRow: { flexDirection: 'row' },
  flute: { flex: 1 },
  orb: { position: 'absolute', borderRadius: 999 },
  orbA: { top: -90, left: -60, width: 260, height: 200 },
  orbB: { top: -40, right: -70, width: 220, height: 170 },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.34)',
  },
});
