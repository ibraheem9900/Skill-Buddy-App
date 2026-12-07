/**
 * Glass token factory — the ONE place the translucent look is defined.
 *
 * Colours come from the project's existing theme (`context/ThemeContext`) and
 * only their alpha/translucency is layered on top, so the palette stays the
 * approved one and text contrast holds in both modes.
 */
import { Platform } from 'react-native';
import { useTheme } from '@/context/ThemeContext';

/**
 * expo-blur 57 blurs on Android only with BOTH a `blurMethod` and a
 * `blurTarget` ref (see components/ui/GlassBlur.tsx). `experimentalBlurMethod`
 * is deprecated and logs a warning, so it is no longer used.
 */
export const ANDROID_BLUR = { blurMethod: 'dimezisBlurViewSdk31Plus' } as const;

export const GLASS_RADIUS = 22;
/**
 * The ONE card radius, app-wide (16). Cards are opaque surfaces with a 1px
 * border and a light shadow — see components/ui/GlassCard.tsx.
 */
export const CARD_RADIUS = 16;
export const GLASS_BLUR_INTENSITY = Platform.OS === 'android' ? 70 : 40;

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
  gradient: ['#DCF0E6', '#F7F9F8', '#CDE9DE'],
  blobs: ['rgba(43, 121, 92, 0.32)', 'rgba(77, 191, 173, 0.34)', 'rgba(224, 249, 237, 0.95)'],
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
  blobs: ['rgba(43, 121, 92, 0.38)', 'rgba(77, 191, 173, 0.26)', 'rgba(224, 249, 237, 0.08)'],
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
