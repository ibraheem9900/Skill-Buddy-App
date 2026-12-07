import React, { useCallback, useRef } from 'react';
import { Alert, ActivityIndicator, Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useRole } from '@/context/RoleContext';
import LogoImage from '@/components/LogoImage';
import GreenGlassHeader from '@/components/GreenGlassHeader';
import useProfilePictureUpload from '@/hooks/useProfilePictureUpload';
import useClientProfile, { formatAmountSpent } from '@/hooks/useClientProfile';
import useProviderDashboard from '@/hooks/useProviderDashboard';
import { usePendingReviews } from '@/hooks/usePendingReviews';
import useProviderProfile from '@/hooks/useProviderProfile';
import { useCreditWallet } from '@/hooks/useWallet';
import { failureCopyKind, resolveDataViewState } from '@/lib/dataState';
import {
  formatCount,
  formatCreditScore,
  formatMonthlyIncome,
  STAT_PLACEHOLDER,
} from '@/lib/bossFeedback';
import { withTabPagerPage } from '@/components/tabBar/TabPagerPage';
import ReputationCard from '@/components/ReputationCard';
import VerificationStatusChip from '@/components/VerificationStatusChip';
import SosButton from '@/components/SosButton';
import useKycStatus from '@/hooks/useKycStatus';

interface MenuItem {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  route?: string;
  action?: () => void;
  color?: string;
  badge?: string;
  /** Optional second line under the label (e.g. a rating summary). */
  subtitle?: string;
  isThemeToggle?: boolean;
}

function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { logout, user } = useAuth();
  const { colors: c, theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const { activeRole, isBothRoles, toggleRole } = useRole();
  const { pickAndUpload, uploading, removePicture, deleting } = useProfilePictureUpload(!!user?.profile_picture);
  // Client activity stats (GET /api/v1/clients/profile) — fetched only while
  // the CLIENT role is active so provider sessions never hit this endpoint.
  const clientStats = useClientProfile();
  // Credit points come from the real wallet (GET /api/v1/wallet/credits).
  const creditWallet = useCreditWallet();
  // Provider-side counts (GET /providers/dashboard) — the previous numbers
  // came from the mock user; they are real now (0 until the dashboard loads).
  const providerStats = useProviderDashboard();
  // My provider PROFILE id (the id /providers/{id}/reviews expects) comes
  // from the already-cached provider profile — no extra lookup request.
  const myProviderProfile = useProviderProfile();
  // "Reviews to write" — same session-cached read as the Home card, so the
  // badge and the list always agree. Hidden at 0, capped at "9+".
  const pendingReviews = usePendingReviews();
  // Item 9 — THIS role's verification state (live endpoint until deployed → pending).
  const kyc = useKycStatus(activeRole, !!user);
  const pendingBadge =
    pendingReviews.count > 0 ? (pendingReviews.count > 9 ? '9+' : String(pendingReviews.count)) : undefined;

  React.useEffect(() => {
    // The provider profile is read in BOTH roles: it is the authoritative
    // "is this user a registered Pilot?" answer behind the role switch and the
    // Available Jobs guard. A client-only account gets status 'none'.
    void myProviderProfile.load();
    if (activeRole === 'PROVIDER') void providerStats.load();
  }, [activeRole, providerStats.load, myProviderProfile.load]);
  const { activeRole: statsRole } = useRole();
  const statsLoadedFor = useRef<'CLIENT' | 'PROVIDER' | null>(null);
  const TAB_HEIGHT = Platform.OS === 'web' ? 84 : 60;

  // Load once per session per role; refetch when returning to the tab with the
  // CLIENT role active (stats change as bookings progress).
  useFocusEffect(
    useCallback(() => {
      if (statsRole === 'CLIENT') {
        if (statsLoadedFor.current !== 'CLIENT') {
          statsLoadedFor.current = 'CLIENT';
          void clientStats.load();
          void creditWallet.load();
        }
      } else {
        statsLoadedFor.current = null; // re-arm for the next CLIENT entry
      }
    }, [statsRole]),
  );

  // A 200 with zeros is "empty" (neutral 0s), never an error. Only a request
  // that actually failed renders the Retry bar, with copy that names the cause.
  const statsState = resolveDataViewState({
    status: clientStats.status,
    hasData: clientStats.profile != null,
    failure: clientStats.failure,
  });
  const statsCopy: Record<ReturnType<typeof failureCopyKind>, string> = {
    network: t('cstat_err_network'),
    timeout: t('cstat_err_timeout'),
    server: t('cstat_err_generic'),
    session: t('cstat_err_session'),
    generic: t('cstat_err_generic'),
  };

  const toggleBtnRef = useRef<View>(null);

  // Identity comes ONLY from the signed-in user (GET /users/me via AuthContext)
  // — the mock-user fallbacks were removed, so a signed-out profile renders
  // empty fields instead of someone else's name and email.
  const firstName = user?.first_name ?? '';
  const lastName = user?.last_name ?? '';
  const name = `${firstName} ${lastName}`.trim();
  const email = user?.email ?? '';
  const profilePicture = user?.profile_picture;

  /** Avatar edit button: with a picture → Change/Remove menu; without → straight to the picker. */
  const handleAvatarAction = () => {
    if (!profilePicture) {
      void pickAndUpload();
      return;
    }
    Alert.alert(t('pp_change_photo'), undefined, [
      { text: t('pp_change_photo'), onPress: () => void pickAndUpload() },
      { text: t('pp_remove_menu'), style: 'destructive', onPress: () => void removePicture() },
      { text: t('action_cancel'), style: 'cancel' },
    ]);
  };

  const handleLogout = () => {
    Alert.alert(t('profile_logout_title'), t('profile_logout_msg'), [
      { text: t('action_cancel'), style: 'cancel' },
      {
        text: t('profile_logout_title'),
        style: 'destructive',
        onPress: async () => {
          // POST /api/v1/auth/logout revokes this device's session server-side.
          // AuthContext.logout() clears local tokens no matter what (401 or
          // network failure still ends in a local logout — routine-action
          // fallback), then we send the user to Login.
          await logout();
          router.replace('/(auth)/login' as any);
        },
      },
    ]);
  };

  const handleThemeToggle = () => {
    if (toggleBtnRef.current) {
      toggleBtnRef.current.measure(
        (_x: number, _y: number, w: number, h: number, pageX: number, pageY: number) => {
          toggleTheme(pageX + w / 2, pageY + h / 2);
        }
      );
    } else {
      toggleTheme();
    }
  };

  /**
   * P3-B — the CLIENT menu the boss asked for: ONLY Personal Information
   * (which now hosts the Documents section), Addresses and Credit Points.
   *
   * Removed here, with the data and endpoints left untouched: Professional
   * Info, the separate Documents entry, My Favorites, Hidden Jobs, My Media,
   * both "My reviews" rows (the list showed it twice) and "Reviews to write".
   * The screens still exist and still work: they are reachable from the
   * features that link to them (see docs/boss-feedback-fixes.md for the list of
   * entry points that were lost).
   */
  const clientSections: { title: string; items: MenuItem[] }[] = [
    {
      title: t('profile_section_general'),
      items: [
        // Documents is a SECTION inside Personal Information now.
        { icon: 'user', label: t('profile_personal_info'), route: '/profile/edit' },
        { icon: 'map-pin', label: t('addr_title'), route: '/profile/addresses' },
        {
          icon: 'star',
          label: t('profile_credit_points'),
          route: '/profile/credit-points',
          // Real wallet balance; '—' until it has loaded (never a fake 0).
          badge:
            creditWallet.status === 'ready'
              ? t('profile_pts', { n: creditWallet.balance.toLocaleString() })
              : '—',
        },
      ],
    },
    {
      title: t('profile_section_payments'),
      items: [
        { icon: 'credit-card', label: t('profile_wallet'), route: '/profile/wallet' },
      ],
    },
    {
      title: t('profile_section_settings'),
      items: [
        { icon: 'sliders', label: t('profile_settings'), route: '/profile/settings' },
        {
          icon: theme === 'dark' ? 'sun' : 'moon',
          label: theme === 'dark' ? t('profile_light_mode') : t('profile_dark_mode'),
          action: handleThemeToggle,
          isThemeToggle: true,
        },
      ],
    },
    {
      title: t('profile_section_support'),
      items: [
        { icon: 'message-circle', label: t('profile_support'), route: '/chat/support' },
        { icon: 'life-buoy', label: t('support_title'), route: '/profile/contact-support' },
        { icon: 'file-text', label: t('profile_my_tickets'), route: '/profile/tickets' },
        { icon: 'shield', label: t('profile_safety'), route: '/profile/safety' },
        { icon: 'book-open', label: t('profile_faqs'), route: '/profile/faqs' },
        { icon: 'edit-3', label: t('profile_blog'), route: '/blog' },
        { icon: 'info', label: t('profile_about'), route: '/profile/about' },
        { icon: 'file', label: t('profile_privacy'), route: '/profile/legal?type=privacy' },
        { icon: 'shield', label: t('profile_terms'), route: '/profile/legal?type=terms' },
      ],
    },
    {
      title: '',
      items: [
        { icon: 'log-out', label: t('profile_logout'), action: handleLogout, color: c.destructive },
      ],
    },
  ];

  /**
   * P3-A — the PILOT menu the boss asked for: Personal Information, Professional
   * Info (WITH Documents + Certifications inside it), Hidden Jobs, Addresses and
   * Reviews to write. "My Media" is gone from the menu and its route.
   * The Earnings section below is untouched.
   */
  const providerSections: { title: string; items: MenuItem[] }[] = [
    {
      title: t('profile_section_general'),
      items: [
        { icon: 'user', label: t('profile_personal_info'), route: '/profile/edit' },
        // Documents + Certifications are tabs INSIDE Professional Info now.
        { icon: 'award', label: t('profile_professional_info'), route: '/profile/professional' },
        { icon: 'activity', label: t('perf_title'), route: '/profile/performance' },
        { icon: 'eye-off', label: t('hidden_jobs_title'), route: '/profile/hidden-jobs' },
        { icon: 'map-pin', label: t('addr_title'), route: '/profile/addresses' },
        { icon: 'star', label: t('fb_pending_title'), route: '/reviews/pending', badge: pendingBadge },
      ],
    },
    {
      title: t('profile_section_earnings'),
      items: [
        { icon: 'dollar-sign', label: t('profile_wallet'), route: '/profile/wallet' },
        { icon: 'trending-up', label: t('earnings_title'), route: '/profile/earnings' },
        { icon: 'briefcase', label: t('payout_title'), route: '/profile/payout' },
      ],
    },
    {
      title: t('profile_section_settings'),
      items: [
        { icon: 'sliders', label: t('profile_settings'), route: '/profile/settings' },
        {
          icon: theme === 'dark' ? 'sun' : 'moon',
          label: theme === 'dark' ? t('profile_light_mode') : t('profile_dark_mode'),
          action: handleThemeToggle,
          isThemeToggle: true,
        },
      ],
    },
    {
      title: t('profile_section_support'),
      items: [
        { icon: 'message-circle', label: t('profile_support'), route: '/chat/support' },
        { icon: 'life-buoy', label: t('support_title'), route: '/profile/contact-support' },
        { icon: 'file-text', label: t('profile_my_tickets'), route: '/profile/tickets' },
        { icon: 'shield', label: t('profile_safety'), route: '/profile/safety' },
        { icon: 'book-open', label: t('profile_faqs'), route: '/profile/faqs' },
        { icon: 'edit-3', label: t('profile_blog'), route: '/blog' },
        { icon: 'info', label: t('profile_about'), route: '/profile/about' },
      ],
    },
    {
      title: '',
      items: [
        { icon: 'log-out', label: t('profile_logout'), action: handleLogout, color: c.destructive },
      ],
    },
  ];

  const SECTIONS = activeRole === 'CLIENT' ? clientSections : providerSections;

  /**
   * P3-C — the stats row.
   *
   * CLIENT: Total Jobs (every job the client posted; drafts and deleted ones are
   * the backend's business — it falls back to completed jobs until the deployed
   * API returns `total_jobs`), Active Jobs, and Credit Score (the SAME wallet
   * balance as the Credit Points row, 0 when there is none).
   *
   * PILOT: Jobs Done, Active Jobs and Monthly Income — the provider's net payout
   * for the CURRENT calendar month (Europe/Tallinn), which the backend computes
   * as INTEGER CENTS. It stays €0 until the backend branch is deployed; the
   * phone never derives a payout itself.
   */
  const statsLoading = activeRole === 'CLIENT' && statsState === 'loading';
  const stats: { label: string; value: string }[] =
    activeRole === 'CLIENT'
      ? [
          {
            label: t('profile_stat_total_jobs'),
            value: formatCount(
              clientStats.profile?.total_jobs ??
                clientStats.profile?.total_completed_jobs ??
                null
            ),
          },
          {
            label: t('profile_stat_active_jobs'),
            value: formatCount(clientStats.profile?.total_active_jobs ?? null),
          },
          {
            label: t('profile_stat_credit_score'),
            value: formatCreditScore(
              creditWallet.status === 'ready' ? creditWallet.balance : null
            ),
          },
        ]
      : [
          {
            label: t('profile_stat_jobs_done'),
            value: formatCount(providerStats.summary?.total_jobs_completed ?? null),
          },
          {
            label: t('profile_stat_active_jobs'),
            value: formatCount(providerStats.summary?.total_jobs_inprogress ?? null),
          },
          {
            label: t('profile_stat_monthly_income'),
            value: formatMonthlyIncome(providerStats.summary?.monthly_income_cents ?? 0),
          },
        ];

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: 'transparent' }]}
      contentContainerStyle={{ paddingBottom: TAB_HEIGHT + insets.bottom + 20 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Profile hero — the same green fluted glass as every other tab header,
          so the name, email, role chip and toggle labels always sit on green. */}
      <GreenGlassHeader style={[styles.profileHeader, { paddingTop: insets.top + 12 }]}>
        {/* Logo mark + theme toggle row — real brand asset, consistent small size with Home header */}
        <View style={styles.headerTopRow}>
          <LogoImage variant="white" height={30} />
          <View ref={toggleBtnRef} collapsable={false}>
            <TouchableOpacity
              style={styles.themeToggleBtn}
              onPress={handleThemeToggle}
              activeOpacity={0.75}
            >
              <Feather name={theme === 'dark' ? 'sun' : 'moon'} size={18} color="#FFF" />
            </TouchableOpacity>
          </View>
        </View>

        {isBothRoles && (
          <View style={styles.roleSwitchWrap}>
            <TouchableOpacity
              style={[styles.roleSwitchOption, activeRole === 'CLIENT' && styles.roleSwitchActive]}
              onPress={() => activeRole !== 'CLIENT' && toggleRole()}
            >
              <Text style={[styles.roleSwitchText, activeRole === 'CLIENT' && { color: c.primary }]}>{t('profile_client')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roleSwitchOption, activeRole === 'PROVIDER' && styles.roleSwitchActive]}
              onPress={() => {
                if (activeRole === 'PROVIDER') return;
                // Not a registered Pilot → open the existing registration entry
                // instead of a dashboard there is no profile for.
                if (myProviderProfile.status === 'none') {
                  router.push('/profile/create-provider' as any);
                  return;
                }
                toggleRole();
              }}
            >
              <Text style={[styles.roleSwitchText, activeRole === 'PROVIDER' && { color: c.primary }]}>{t('profile_pilot')}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.avatarWrap}>
          <View style={[styles.avatar, { backgroundColor: 'rgba(255,255,255,0.2)', borderColor: 'rgba(255,255,255,0.4)' }]}>
            {profilePicture ? (
              <Image source={{ uri: profilePicture }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>{firstName.charAt(0).toUpperCase()}</Text>
            )}
          </View>
          <TouchableOpacity
            style={[styles.editAvatarBtn, { backgroundColor: c.primary, borderColor: '#FFF', opacity: uploading || deleting ? 0.6 : 1 }]}
            onPress={handleAvatarAction}
            disabled={uploading || deleting}
            accessibilityLabel={t('pp_change_photo')}
          >
            {uploading || deleting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Feather name="camera" size={14} color="#FFF" />
            )}
          </TouchableOpacity>
        </View>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.email}>{email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>{activeRole === 'CLIENT' ? t('profile_client') : t('profile_pilot')}</Text>
        </View>

        {/* Item 9 — each role shows ITS OWN status next to the avatar. */}
        <VerificationStatusChip
          status={kyc.status}
          reason={kyc.reason}
          reupload={kyc.reupload}
          loading={kyc.loading}
        />
      </GreenGlassHeader>

      {/* Stats — live client activity stats (GET /api/v1/clients/profile) while
          the CLIENT role is active. A 200 with zeros renders real zeros and NO
          retry; the retry bar exists only for a request that actually failed,
          and its copy names the cause (only 'network' mentions the connection).
          "No client profile" is a neutral zero state with an explanatory line. */}
      <Animated.View entering={FadeInDown.delay(80).duration(400)}>
        <View style={[styles.statsCard, { backgroundColor: c.card, shadowColor: '#000' }]}>
          {activeRole === 'CLIENT' && statsState === 'error' && (
            <TouchableOpacity
              style={[styles.statsErrorBar, { borderBottomColor: c.border }]}
              onPress={() => void clientStats.refresh()}
            >
              <Text style={[styles.statsErrorText, { color: c.destructive }]}>
                {statsCopy[failureCopyKind(clientStats.failure)]}
              </Text>
              <Text style={[styles.statsRetryText, { color: c.primary }]}>{t('cstat_retry')}</Text>
            </TouchableOpacity>
          )}
          <View style={styles.statsRow}>
          {stats.map((stat, i) => (
            <View key={i} style={[styles.statItem, i < 2 && { borderRightWidth: 1, borderRightColor: c.border }]}>
              {statsLoading ? (
                <View style={[styles.statSkeleton, { backgroundColor: c.muted }]} />
              ) : (
                <Text style={[styles.statValue, { color: c.primary }]}>{stat.value}</Text>
              )}
              <Text style={[styles.statLabel, { color: c.mutedForeground }]}>{stat.label}</Text>
            </View>
          ))}
          </View>
          {activeRole === 'CLIENT' && statsState === 'unavailable' && (
            <Text style={[styles.statsNote, { color: c.mutedForeground }]}>
              {t('cstat_not_ready')}
            </Text>
          )}
        </View>
      </Animated.View>

      {/* Item 8 — the Pilot's reputation, directly under the stats card.
          Client profile never renders it. */}
      {activeRole === 'PROVIDER' ? (
        <ReputationCard
          profile={myProviderProfile.profile ?? null}
          loading={myProviderProfile.status === 'loading'}
        />
      ) : null}

      {/* Items 13/14 — SOS is at the TOP of the Main Menu, always reachable. */}
      <View style={styles.sosWrap}>
        <SosButton compact />
      </View>

      {/* Menu Sections */}
      {SECTIONS.map((section, si) => (
        <Animated.View key={si} entering={FadeInDown.delay(120 + si * 40).duration(350)}>
          {section.title ? (
            <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>{section.title}</Text>
          ) : (
            <View style={{ height: 16 }} />
          )}
          <View style={[styles.menuCard, { backgroundColor: c.card, borderColor: c.border }]}>
            {section.items.map((item, ii) => (
              <TouchableOpacity
                key={ii}
                style={[
                  styles.menuItem,
                  ii < section.items.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.border },
                ]}
                onPress={item.action ?? (() => item.route && router.push(item.route as any))}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.menuIcon,
                    { backgroundColor: item.color ? c.destructiveLight : c.accent },
                  ]}
                >
                  <Feather name={item.icon} size={18} color={item.color ?? c.primary} />
                </View>
                <View style={styles.menuLabelWrap}>
                  <Text style={[styles.menuLabel, { color: item.color ?? c.text }]}>
                    {item.label}
                  </Text>
                  {item.subtitle ? (
                    <Text
                      style={[styles.menuSub, { color: c.mutedForeground }]}
                      numberOfLines={1}
                    >
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                {item.badge ? (
                  <View style={[styles.badge, { backgroundColor: c.primaryLight }]}>
                    <Text style={[styles.badgeText, { color: c.primary }]}>{item.badge}</Text>
                  </View>
                ) : !item.action ? (
                  <Feather name="chevron-right" size={18} color={c.border} />
                ) : null}
              </TouchableOpacity>
            ))}
          </View>
        </Animated.View>
      ))}

      {/* Build identity, exactly where QA can reach it: the app version and the
          currently-running OTA update id. Both change with a store build / OTA,
          so a screenshot is enough to prove which bundle is installed. */}
      <View style={styles.buildInfo}>
        <Text style={[styles.buildInfoText, { color: c.mutedForeground }]}>
          {t('profile_build_info', {
            version: Constants.expoConfig?.version ?? '—',
            update: Updates.updateId ?? 'embedded',
          })}
        </Text>
        <Text style={[styles.buildInfoText, { color: c.mutedForeground }]}>
          {`${Updates.channel ?? '—'} · ${Updates.runtimeVersion ?? '—'}`}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  profileHeader: {
    alignItems: 'center',
    paddingBottom: 28,
    paddingHorizontal: 20,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 16,
  },
  themeToggleBtn: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleSwitchWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    padding: 3,
    marginBottom: 16,
  },
  roleSwitchOption: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 9 },
  roleSwitchActive: { backgroundColor: '#FFFFFF' },
  // Inactive label is FULL white on the green glass (it used to be a 0.85
  // wash over a pale header, which is why it disappeared in light mode).
  roleSwitchText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, color: '#FFFFFF' },
  avatarWrap: { position: 'relative', marginBottom: 12 },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  avatarText: { fontFamily: 'Manrope_700Bold', fontSize: 36, color: '#FFF' },
  avatarImage: { width: '100%', height: '100%', borderRadius: 44 },
  editAvatarBtn: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 20, color: '#FFF', marginBottom: 2 },
  email: { fontFamily: 'Manrope_400Regular', fontSize: 13, color: 'rgba(255,255,255,0.92)', marginBottom: 10 },
  roleBadge: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.38)',
  },
  roleText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, color: '#FFF' },
  statsCard: {
    marginHorizontal: 16,
    borderRadius: 16,
    marginTop: -20,
    elevation: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    overflow: 'hidden',
  },
  statsRow: { flexDirection: 'row' },
  statsNote: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 16 },
  statValue: { fontFamily: 'Manrope_700Bold', fontSize: 20 },
  statLabel: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 2 },
  statSpinner: { height: 24, marginBottom: 0 },
  statSkeleton: { width: 44, height: 22, borderRadius: 6, marginBottom: 4 },
  statsErrorBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  statsErrorText: { fontFamily: 'Manrope_400Regular', fontSize: 11, flexShrink: 1 },
  statsRetryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 11 },
  sectionTitle: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    marginTop: 20,
    marginBottom: 8,
    paddingHorizontal: 20,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  buildInfo: { alignItems: 'center', gap: 2, paddingHorizontal: 20, paddingTop: 20 },
  buildInfoText: { fontFamily: 'Manrope_400Regular', fontSize: 10, textAlign: 'center' },
  sosWrap: { paddingHorizontal: 16, marginTop: 14, alignItems: 'flex-start' },
  menuCard: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 14 },
  menuIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 14 },
  menuLabelWrap: { flex: 1, gap: 2 },
  menuSub: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  badgeText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
});

export default withTabPagerPage(ProfileScreen, 4);
