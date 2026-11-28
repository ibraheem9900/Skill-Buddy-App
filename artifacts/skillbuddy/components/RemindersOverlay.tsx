import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useRole } from '@/context/RoleContext';
import { useTheme } from '@/context/ThemeContext';
import useKycStatus from '@/hooks/useKycStatus';
import useReminderJobs from '@/hooks/useReminderJobs';
import { otherBanners, pickVisibleBanner, type BannerCandidate } from '@/lib/reminderBanners';
import { buildReminderCandidates, reminderRoute } from '@/lib/reminders';
import {
  addDismissed,
  dayKey,
  dismissedStorageKey,
  isDismissed,
  parseDismissed,
  type DismissedReminders,
} from '@/lib/reminderDismiss';
import { missingRequiredDocuments } from '@/lib/requiredDocuments';

/**
 * Item 2 — ONE floating reminder, mounted once in the tabs layout.
 *
 * Priority is the tested queue in lib/reminderBanners:
 *   payment > appointment > documents > welcome
 * Only the winner renders; the rest live behind "+N more". It floats on every
 * main tab, fades in, and is anchored just ABOVE the tab bar (clearing both the
 * tab bar and the bottom safe area), because anchoring it under the header
 * would cover the Home location/search row and the "Post a Job" pill — both
 * primary controls. The offset is computed from the same tab-bar constants the
 * screens use.
 *
 * SOURCES ARE REAL (lib/reminders): a PAYMENT_PENDING job from GET /jobs, an
 * assigned job starting within 24 hours, and documents only when
 * GET /users/verification-status answered. No endpoint → no reminder.
 *
 * DISMISSAL is per user, per item, per day (lib/reminderDismiss) so a pending
 * payment comes back tomorrow instead of disappearing forever.
 *
 * The welcome banner is NOT duplicated here: it stays on Home (one place).
 */
const TAB_BAR_HEIGHT = Platform.OS === 'web' ? 84 : 60;
const BOTTOM_GAP = 10;

const KIND_ICON: Record<BannerCandidate['kind'], React.ComponentProps<typeof Feather>['name']> = {
  payment: 'credit-card',
  reminder: 'clock',
  documents: 'file-text',
  welcome: 'smile',
};

export default function RemindersOverlay() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { user } = useAuth();
  const { activeRole } = useRole();

  const signedIn = !!user;
  const { jobs } = useReminderJobs(signedIn);
  const kyc = useKycStatus(activeRole, signedIn);

  const [dismissed, setDismissed] = useState<DismissedReminders>({ day: '', ids: [] });
  const [expanded, setExpanded] = useState(false);
  const today = dayKey(Date.now());
  const storageKey = dismissedStorageKey(user?.id ?? null);

  // Read today's dismissals once per account.
  useEffect(() => {
    if (!storageKey) {
      setDismissed({ day: today, ids: [] });
      return;
    }
    let alive = true;
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (alive) setDismissed(parseDismissed(raw, today));
      })
      .catch(() => {
        if (alive) setDismissed({ day: today, ids: [] });
      });
    return () => {
      alive = false;
    };
  }, [storageKey, today]);

  const candidates = useMemo(
    () =>
      buildReminderCandidates({
        jobs,
        nowMs: Date.now(),
        documentsMissing: missingRequiredDocuments(kyc.documents).length,
        documentsFromServer: kyc.fromServer,
      }).filter((candidate) => !isDismissed(dismissed, candidate.id, today)),
    [jobs, kyc.documents, kyc.fromServer, dismissed, today]
  );

  const winner = pickVisibleBanner(candidates);
  const others = otherBanners(candidates, winner);

  const dismiss = useCallback(
    (id: string) => {
      const next = addDismissed(dismissed, id, today);
      setDismissed(next);
      setExpanded(false);
      if (storageKey) void AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
    },
    [dismissed, storageKey, today]
  );

  const open = useCallback(
    (candidate: BannerCandidate | null) => {
      const route = reminderRoute(candidate);
      if (!route) return;
      router.push(route as any);
    },
    [router]
  );

  if (!signedIn || !winner) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: TAB_BAR_HEIGHT + insets.bottom + BOTTOM_GAP }]}
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        entering={FadeIn.duration(240)}
        exiting={FadeOut.duration(160)}
        style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}
      >
        <TouchableOpacity
          style={styles.main}
          activeOpacity={0.85}
          onPress={() => open(winner)}
          accessibilityRole="button"
        >
          <View style={[styles.icon, { backgroundColor: c.primaryLight }]}>
            <Feather name={KIND_ICON[winner.kind]} size={15} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
              {t(winner.title as any)}
            </Text>
            {winner.subtitle ? (
              <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={1}>
                {t(winner.subtitle as any)}
              </Text>
            ) : null}
          </View>
          <Feather name="chevron-right" size={16} color={c.mutedForeground} />
        </TouchableOpacity>

        <View style={styles.footerRow}>
          {others.length > 0 ? (
            <TouchableOpacity
              onPress={() => setExpanded((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={[styles.more, { color: c.primary }]}>
                {t('banner_more', { n: others.length })}
              </Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
          <Pressable
            onPress={() => dismiss(winner.id)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('banner_dismiss')}
          >
            <Feather name="x" size={14} color={c.mutedForeground} />
          </Pressable>
        </View>

        {expanded && others.length > 0 ? (
          <View style={[styles.moreList, { borderTopColor: c.border }]}>
            {others.map((candidate) => (
              <TouchableOpacity
                key={`${candidate.kind}-${candidate.id}`}
                style={styles.moreRow}
                onPress={() => {
                  setExpanded(false);
                  open(candidate);
                }}
                accessibilityRole="button"
              >
                <Feather name={KIND_ICON[candidate.kind]} size={13} color={c.primary} />
                <Text style={[styles.moreText, { color: c.text }]} numberOfLines={1}>
                  {t(candidate.title as any)}
                </Text>
                <Feather name="chevron-right" size={13} color={c.mutedForeground} />
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, zIndex: 30 },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  main: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  sub: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: 1 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 40,
    paddingTop: 4,
  },
  more: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  moreList: { borderTopWidth: 1, marginTop: 6, paddingTop: 4 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  moreText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 12 },
});
