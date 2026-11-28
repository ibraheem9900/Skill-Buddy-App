import React, { useCallback } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { BACK_FALLBACK_HREF, resolveBackAction } from '@/lib/backNavigation';

interface Props {
  /** A screen-specific action (e.g. "are you sure you want to leave?"). */
  onPress?: () => void;
  color?: string;
  style?: object;
  /** Where to land when there is NO history. Jobs tab by default. */
  fallbackHref?: string;
}

/**
 * Standard circular back button — used on every screen with a back action.
 *
 * FIX (boss's item 3): `router.back()` alone is a silent no-op when the screen
 * has no history (opened from a notification/deep link, or right after the post
 * wizard's `router.replace('/job/{id}')`). That is exactly why the Job Details
 * back button "did nothing" on the first tap. The button now:
 *   • goes back when the navigator really can, otherwise replaces to the Jobs
 *     tab, so the FIRST tap always has a visible effect;
 *   • has a 12 dp hitSlop on every side (the old value was 8) and a 40 dp
 *     visible circle, so the target is comfortable without changing the look.
 */
export default function BackButton({ onPress, color, style, fallbackHref = BACK_FALLBACK_HREF }: Props) {
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const handlePress = useCallback(() => {
    if (onPress) {
      onPress();
      return;
    }
    const action = resolveBackAction(router.canGoBack());
    if (action === 'back') router.back();
    else router.replace(fallbackHref as never);
  }, [fallbackHref, onPress, router]);

  return (
    <TouchableOpacity
      style={[styles.btn, { backgroundColor: c.surface, shadowColor: '#000' }, style]}
      onPress={handlePress}
      activeOpacity={0.75}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      pressRetentionOffset={12}
      accessibilityRole="button"
      accessibilityLabel={t('action_back')}
    >
      <Feather name="chevron-left" size={22} color={color ?? c.text} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
});
