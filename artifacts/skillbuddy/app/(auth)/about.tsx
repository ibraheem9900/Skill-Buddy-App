import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import LogoImage from '@/components/LogoImage';
import OnboardingProgress from '@/components/OnboardingProgress';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, PrimaryButton, useGlass } from '@/components/ui';

const POINTS = [
  { icon: 'briefcase' as const, titleKey: 'onb_about_point_1' as const, descKey: 'onb_about_point_1_desc' as const },
  { icon: 'shield' as const, titleKey: 'onb_about_point_2' as const, descKey: 'onb_about_point_2_desc' as const },
  { icon: 'credit-card' as const, titleKey: 'onb_about_point_3' as const, descKey: 'onb_about_point_3_desc' as const },
];

export default function OnboardingAbout() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const g = useGlass();

  const skip = () => router.replace('/(auth)/choice');

  return (
    <SafeScreen>
      {/* Skip button */}
      <View style={[styles.skipWrap, { top: spacing.top }]}>
        <PressableScale
          onPress={skip}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('onb_skip')}
        >
          <Text style={[styles.skipText, { color: c.primary }]}>{t('onb_skip')}</Text>
        </PressableScale>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: spacing.top + 44, paddingBottom: spacing.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Standalone SkillBuddy logo */}
        <Animated.View entering={FadeInDown.delay(60).duration(320)} style={styles.logoWrap}>
          <LogoImage variant={g.isDark ? 'light' : 'green'} height={40} animateOnMount={false} />
        </Animated.View>

        {/* Heading + description */}
        <Animated.View entering={FadeInDown.delay(120).duration(320)} style={styles.textWrap}>
          <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
            {t('onb_about_title')}
          </Text>
          <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('onb_about_desc')}</Text>
        </Animated.View>

        {/* Feature points — staggered slide-in */}
        <View style={styles.pointsWrap}>
          {POINTS.map((p, i) => (
            <Animated.View key={p.titleKey} entering={FadeInDown.delay(160 + i * 70).duration(300)}>
              <View
                style={[
                  styles.pointRow,
                  { backgroundColor: g.flatFill, borderColor: g.border },
                ]}
              >
                <View style={[styles.pointIcon, { backgroundColor: c.primaryLight }]}>
                  <Feather name={p.icon} size={20} color={c.primary} />
                </View>
                <View style={styles.pointText}>
                  <Text style={[styles.pointTitle, { color: c.text }]}>{t(p.titleKey)}</Text>
                  <Text style={[styles.pointDesc, { color: c.mutedForeground }]}>
                    {t(p.descKey)}
                  </Text>
                </View>
              </View>
            </Animated.View>
          ))}
        </View>
      </ScrollView>

      {/* Bottom: progress dots + Next, above the system bar */}
      <Animated.View entering={FadeInUp.delay(320).duration(320)} style={styles.bottomWrap}>
        <GlassCard blur contentStyle={styles.bottomBar}>
          <OnboardingProgress total={4} current={1} activeColor={c.primary} inactiveColor={c.border} />
          <PrimaryButton label={t('onb_next')} onPress={() => router.push('/(auth)/privacy' as any)} />
        </GlassCard>
      </Animated.View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  skipWrap: { position: 'absolute', right: 22, zIndex: 10 },
  skipText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  content: { paddingHorizontal: 22, alignItems: 'center' },
  logoWrap: { alignItems: 'center', marginBottom: 24 },
  textWrap: { alignItems: 'center', marginBottom: 26, paddingHorizontal: 4 },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 25,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  pointsWrap: { width: '100%', gap: 12 },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 15,
    borderRadius: 18,
    borderWidth: 1,
  },
  pointIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { flex: 1 },
  pointTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 15, marginBottom: 2 },
  pointDesc: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 18 },
  bottomWrap: { paddingHorizontal: 22, paddingBottom: 10 },
  bottomBar: { padding: 16, gap: 16 },
});
