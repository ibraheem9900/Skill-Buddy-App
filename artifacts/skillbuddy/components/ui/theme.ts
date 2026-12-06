/**
 * Glass token factory — the ONE place the translucent look is defined.
 *
 * Colours come from the project's existing theme (`context/ThemeContext`) and
 * only their alpha/translucency is layered on top, so the palette stays the
 * approved one and text contrast holds in both modes.
 */
import { Platform } from 'react-native';
import { useTheme } from '@/context/ThemeContext';

/** expo-blur only blurs on Android when a blur method is named explicitly. */
export const ANDROID_BLUR = { experimentalBlurMethod: 'dimezisBlurView' } as const;

export const GLASS_RADIUS = 22;
export const GLASS_BLUR_INTENSITY = Platform.OS === 'android' ? 55 : 40;

interface GlassPalette {
  cardFill: string;
  /** Slightly denser — for the one hero/primary card per screen. */
  elevatedFill: string;
  /** Nearly flat — rows inside lists (no blur). */
  flatFill: string;
  border: string;
  highlight: string;
  field: string;
  fieldBorder: string;
  social: string;
  gradient: [string, string, string];
  blobs: [string, string, string];
}

const LIGHT: GlassPalette = {
  cardFill: 'rgba(255, 255, 255, 0.58)',
  elevatedFill: 'rgba(255, 255, 255, 0.74)',
  flatFill: 'rgba(255, 255, 255, 0.66)',
  border: 'rgba(255, 255, 255, 0.85)',
  highlight: 'rgba(255, 255, 255, 0.95)',
  field: 'rgba(255, 255, 255, 0.68)',
  fieldBorder: 'rgba(43, 121, 92, 0.16)',
  social: 'rgba(255, 255, 255, 0.8)',
  gradient: ['#EAF7F0', '#F8F8F8', '#DFF1E8'],
  blobs: ['rgba(43, 121, 92, 0.22)', 'rgba(77, 191, 173, 0.24)', 'rgba(224, 249, 237, 0.9)'],
};

const DARK: GlassPalette = {
  cardFill: 'rgba(18, 26, 24, 0.55)',
  elevatedFill: 'rgba(22, 32, 30, 0.72)',
  flatFill: 'rgba(20, 28, 26, 0.62)',
  border: 'rgba(255, 255, 255, 0.16)',
  highlight: 'rgba(255, 255, 255, 0.16)',
  field: 'rgba(255, 255, 255, 0.07)',
  fieldBorder: 'rgba(255, 255, 255, 0.14)',
  social: 'rgba(255, 255, 255, 0.08)',
  gradient: ['#05090A', '#0A0D0D', '#0C1713'],
  blobs: ['rgba(43, 121, 92, 0.28)', 'rgba(77, 191, 173, 0.18)', 'rgba(224, 249, 237, 0.06)'],
};

export interface GlassTokens extends GlassPalette {
  isDark: boolean;
  blurTint: 'light' | 'dark';
  androidBlur: typeof ANDROID_BLUR;
  blurIntensity: number;
}

export function useGlass(): GlassTokens {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const palette = isDark ? DARK : LIGHT;
  return {
    ...palette,
    isDark,
    blurTint: isDark ? 'dark' : 'light',
    androidBlur: ANDROID_BLUR,
    blurIntensity: GLASS_BLUR_INTENSITY,
  };
}
