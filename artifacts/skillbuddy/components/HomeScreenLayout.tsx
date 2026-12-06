import React, { type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather, MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import LogoImage from '@/components/LogoImage';
import GlassBlur from '@/components/ui/GlassBlur';

/**
 * HomeScreenLayout — the WHOLE Home screen chrome, shared by the Client and
 * the Pilot (boss's item 2).
 *
 * The green rounded header (logo, bell + unread dot, location selector, search
 * bar + filter button), the scroll behaviour, the pull-to-refresh, the dark
 * theme glow and the bottom breathing room (tab bar + safe-area inset) are
 * rendered here ONCE. A screen supplies only content `children`, which is how
 * the two roles keep an identical structure: the only per-role difference is
 * the offers section the caller puts inside.
 */
export interface HomeScreenLayoutProps {
  locationLabel: string;
  onPressLocation: () => void;
  onPressSearch: () => void;
  onPressFilter: () => void;
  onPressBell: () => void;
  unreadCount?: number;
  /** The client's credit-points pill, when there is one. */
  pointsPill?: ReactNode;
  refreshing: boolean;
  onRefresh: () => void;
  children: ReactNode;
}

export default function HomeScreenLayout({
  locationLabel,
  onPressLocation,
  onPressSearch,
  onPressFilter,
  onPressBell,
  unreadCount = 0,
  pointsPill,
  refreshing,
  onRefresh,
  children,
}: HomeScreenLayoutProps) {
  const insets = useSafeAreaInsets();
  const { theme, colors: c } = useTheme();
  const { t } = useLanguage();
  const isDark = theme === 'dark';
  const TAB_H = Platform.OS === 'web' ? 84 : 60;

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: isDark ? 'rgba(12, 17, 17, 0.86)' : 'rgba(43, 121, 92, 0.92)',
            paddingTop: insets.top + 10,
          },
        ]}
      >
        {/* Frosted brand header — the same glass the tab bar and cards use. */}
        <GlassBlur intensity={70} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        {isDark && (
          <View style={styles.headerGlow} pointerEvents="none">
            <LinearGradient
              colors={['rgba(77,191,173,0.22)', 'rgba(77,191,173,0.07)', 'transparent']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
            />
            <View style={styles.headerGlowOrb} />
          </View>
        )}

        <View style={styles.logoRow}>
          <LogoImage variant="white" height={30} />
          <View style={styles.headerActions}>
            {pointsPill}
            <TouchableOpacity
              style={[styles.notifBtn, { borderColor: 'rgba(255,255,255,0.3)' }]}
              onPress={onPressBell}
              accessibilityRole="button"
              accessibilityLabel={t('notifications_title')}
            >
              <Feather name="bell" size={18} color="#FFF" />
              {unreadCount > 0 ? (
                <View style={[styles.notifBadge, { borderColor: c.headerBg }]}>
                  <Text style={styles.notifBadgeText}>
                    {unreadCount > 9 ? '9+' : String(unreadCount)}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.locationRow}>
          <MaterialIcons name="location-on" size={15} color="#FFB800" />
          <TouchableOpacity style={styles.locationBtn} onPress={onPressLocation}>
            <Text style={styles.locationText} numberOfLines={1}>
              {locationLabel}
            </Text>
            <Feather name="chevron-down" size={13} color="#FFF" />
          </TouchableOpacity>
        </View>

        <Pressable
          style={styles.searchWrap}
          onPress={onPressSearch}
          accessibilityRole="button"
          accessibilityLabel={t('search_placeholder')}
        >
          <View style={styles.searchBar}>
            <Feather name="search" size={15} color="#9E9E9E" />
            <Text style={styles.searchPlaceholder}>{t('search_placeholder')}</Text>
          </View>
          <TouchableOpacity
            style={styles.filterBtn}
            onPress={onPressFilter}
            accessibilityRole="button"
            accessibilityLabel={t('jobs_filter_title')}
          >
            <Feather name="sliders" size={15} color={c.primary} />
          </TouchableOpacity>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_H + 20 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.primary}
            colors={[c.primary]}
          />
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    overflow: 'hidden',
  },
  headerGlow: { ...StyleSheet.absoluteFill },
  headerGlowOrb: {
    position: 'absolute',
    top: -70,
    alignSelf: 'center',
    width: 260,
    height: 160,
    borderRadius: 130,
    backgroundColor: 'rgba(46, 158, 122, 0.12)',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 10 },
  locationBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locationText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, color: '#FFF' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notifBtn: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E74C3C',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { fontFamily: 'Manrope_700Bold', fontSize: 10, color: '#FFF' },
  searchWrap: { flexDirection: 'row', gap: 8 },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 42,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchPlaceholder: { fontFamily: 'Manrope_400Regular', fontSize: 13, color: '#9E9E9E' },
  // Same height as the search bar beside it — they were 42×auto vs 42×auto
  // with different vertical padding, which is why the filter looked off-axis.
  filterBtn: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
