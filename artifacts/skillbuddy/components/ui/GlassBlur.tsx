/**
 * GlassBlur — the ONE blur primitive every glass surface uses.
 *
 * Why this exists: expo-blur 57 changed the Android API. A BlurView on Android
 * only blurs when it is given a `blurTarget` pointing at a `BlurTargetView`;
 * the old `experimentalBlurMethod` prop is deprecated and, without a target,
 * the native side falls back to "none" — i.e. a flat translucent view. That is
 * exactly why the app looked un-glassy on Android while iOS looked right.
 *
 * `GlassTargetProvider` renders the shared backdrop inside a single
 * BlurTargetView (one per app — expo-blur throws on duplicate targets) and
 * publishes its ref. Every GlassBlur below it samples that backdrop, so cards,
 * sheets, headers and the tab bar all frost the same scenery.
 *
 * If no target is available (a surface outside the provider, e.g. inside a
 * Modal on Android) GlassBlur falls back to a frosted gradient instead of
 * pretending to blur — it still reads as glass and never crashes.
 */
import React, { createContext, useContext, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BlurView, BlurTargetView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

const GlassTargetContext = createContext<React.RefObject<View | null> | null>(null);

/** The Android blur method; the SDK 31+ variant degrades to none on old OSes. */
export const ANDROID_BLUR_METHOD = 'dimezisBlurViewSdk31Plus' as const;

/**
 * Publishes the app's single blur target. `backdrop` is rendered inside the
 * target view (Android only); on every other platform it is a plain layer.
 */
export function GlassTargetProvider({
  backdrop,
  children,
}: {
  backdrop: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<View | null>(null);

  if (Platform.OS !== 'android') {
    return (
      <GlassTargetContext.Provider value={null}>
        <View style={styles.root}>
          {backdrop}
          {children}
        </View>
      </GlassTargetContext.Provider>
    );
  }

  return (
    <GlassTargetContext.Provider value={ref}>
      <View style={styles.root}>
        <BlurTargetView ref={ref} pointerEvents="none" style={StyleSheet.absoluteFill}>
          {backdrop}
        </BlurTargetView>
        {children}
      </View>
    </GlassTargetContext.Provider>
  );
}

interface GlassBlurProps {
  intensity: number;
  tint: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
  /** Android only — perceived strength; expo-blur divides by this. */
  blurReductionFactor?: number;
  children?: React.ReactNode;
  /**
   * True for surfaces rendered in their own native window (a Modal). A blur
   * target lives in the app window and cannot be resolved from a Modal, so
   * these use the frosted-gradient fallback instead of a blur that would
   * silently degrade to "none".
   */
  local?: boolean;
}

/**
 * BlurView wired to the shared target. On Android without a target it renders
 * a frosted gradient (visible glass, no fake claim of real blur).
 */
export default function GlassBlur({
  intensity,
  tint,
  style,
  blurReductionFactor = 4,
  children,
  local = false,
}: GlassBlurProps) {
  const target = useContext(GlassTargetContext);

  if (Platform.OS === 'android') {
    if (!target || local) {
      return (
        <View style={style}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <LinearGradient
              colors={
                tint === 'dark'
                  ? ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.03)']
                  : ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.28)']
              }
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
          {children}
        </View>
      );
    }
    return (
      <BlurView
        intensity={intensity}
        tint={tint}
        blurTarget={target}
        blurMethod={ANDROID_BLUR_METHOD}
        blurReductionFactor={blurReductionFactor}
        style={style}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <BlurView intensity={intensity} tint={tint} style={style}>
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
