import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useRole } from '@/context/RoleContext';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useProviderProfile } from '@/hooks/useProviderProfile';
import { evaluateSuspension, isPilotBlocked, suspensionReasonKey } from '@/lib/suspension';
import { SUSPENSION_RATING_THRESHOLD } from '@/constants/suspension';

/**
 * SuspensionGate — the NON-DISMISSIBLE pilot suspension screen.
 *
 * WHEN IT SHOWS: only in the PILOT role, and only when the pilot really is
 * suspended. The state comes from lib/suspension:
 *   • a backend suspension flag on /providers/profile (authoritative), else
 *   • the local rule — at least one review and a rating strictly below 4.0
 *     (constants/suspension.ts; the minimum-review count needs boss sign-off).
 *
 * WHY IT IS NON-DISMISSIBLE: while it renders there is no back arrow, no close
 * button, hardware/gesture back is swallowed, and no pilot tab, job, wallet or
 * bid screen is mounted — the whole `(tabs)` tree is replaced, so the gate cannot
 * be "escaped" by navigating underneath it. It is re-derived on every mount and
 * on every foreground, so it survives an app restart and disappears by itself
 * once the profile no longer reports a suspension.
 *
 * WHAT IT OFFERS: exactly three actions — Contact support, Switch to Client (the
 * client role stays fully usable) and Log out.
 */
export default function SuspensionGate({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { activeRole, setActiveRole } = useRole();
  const { user, logout } = useAuth();
  const { status, profile, load } = useProviderProfile();

  const [foregroundTick, setForegroundTick] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;

  // Read the profile on mount (the gate is above the tabs, so this is the first
  // place a fresh launch can learn about a suspension).
  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  // Re-derive on every foreground: a suspension applied while the app was in the
  // background must appear before the pilot can bid again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setForegroundTick((tick) => tick + 1);
        if (user) void load(true);
      }
    });
    return () => subscription.remove();
  }, [user, load]);

  const state = evaluateSuspension(profile);
  const blocked = isPilotBlocked(state, activeRole);

  // Android hardware back is swallowed while blocked (iOS gestures are disabled
  // by `gestureEnabled: false` on the tab stack and by having no back button).
  useEffect(() => {
    if (!blocked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [blocked]);

  useEffect(() => {
    if (!blocked) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [blocked, fade, foregroundTick]);

  if (!blocked) return <>{children}</>;

  const ratingText =
    state.rating !== null
      ? t('susp_rating_line', {
          rating: state.rating.toFixed(2),
          min: SUSPENSION_RATING_THRESHOLD.toFixed(1),
        })
      : t('susp_rating_unknown');

  const untilText = state.until ? t('susp_until', { date: state.until.slice(0, 10) }) : null;

  return (
    <Animated.View style={[styles.root, { backgroundColor: c.background, opacity: fade }]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 36,
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.iconWrap, { backgroundColor: c.destructiveLight }]}>
          <Feather name="alert-triangle" size={36} color={c.destructive} />
        </View>

        <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
          {t('susp_title')}
        </Text>
        <Text style={[styles.reason, { color: c.mutedForeground }]}>{t(suspensionReasonKey(state))}</Text>

        <View style={[styles.ratingCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.ratingLine, { color: c.text }]}>{ratingText}</Text>
          {untilText ? <Text style={[styles.until, { color: c.mutedForeground }]}>{untilText}</Text> : null}
        </View>

        <View style={[styles.blockedCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.blockedTitle, { color: c.text }]}>{t('susp_blocked_title')}</Text>
          <View style={styles.blockedRow}>
            <Feather name="x-circle" size={14} color={c.destructive} />
            <Text style={[styles.blockedItem, { color: c.mutedForeground }]}>{t('susp_blocked_jobs')}</Text>
          </View>
          <View style={styles.blockedRow}>
            <Feather name="x-circle" size={14} color={c.destructive} />
            <Text style={[styles.blockedItem, { color: c.mutedForeground }]}>{t('susp_blocked_bids')}</Text>
          </View>
        </View>

        {/* The recovery wording is NOT ours to write: flagged as a placeholder. */}
        <Text style={[styles.recovery, { color: c.mutedForeground }]}>{t('susp_recovery_placeholder')}</Text>

        <TouchableOpacity
          style={[styles.primary, { backgroundColor: c.primary }]}
          onPress={() => router.push('/profile/contact-support' as any)}
          accessibilityRole="button"
        >
          <Feather name="life-buoy" size={16} color={c.primaryForeground} />
          <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('susp_contact_support')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondary, { borderColor: c.border }]}
          onPress={() => setActiveRole('CLIENT')}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryText, { color: c.text }]}>{t('susp_switch')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondary, { borderColor: c.destructive }]}
          onPress={() => void logout()}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryText, { color: c.destructive }]}>{t('susp_logout')}</Text>
        </TouchableOpacity>

        {status === 'error' ? (
          <TouchableOpacity onPress={() => void load(true)} accessibilityRole="button">
            <Text style={[styles.retry, { color: c.primary }]}>{t('p3_retry')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconWrap: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 22, textAlign: 'center', marginBottom: 8 },
  reason: { fontFamily: 'Manrope_400Regular', fontSize: 13.5, lineHeight: 20, textAlign: 'center', marginBottom: 18 },
  ratingCard: { alignSelf: 'stretch', borderWidth: 1, borderRadius: 14, padding: 14, alignItems: 'center', gap: 4 },
  ratingLine: { fontFamily: 'Manrope_700Bold', fontSize: 15, textAlign: 'center' },
  until: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  blockedCard: { alignSelf: 'stretch', borderWidth: 1, borderRadius: 14, padding: 14, gap: 8, marginTop: 12 },
  blockedTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  blockedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  blockedItem: { fontFamily: 'Manrope_400Regular', fontSize: 12.5 },
  recovery: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 16, marginBottom: 8 },
  primary: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 15, marginTop: 8 },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  secondary: { alignSelf: 'stretch', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingVertical: 13, marginTop: 10 },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  retry: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, marginTop: 14 },
});
