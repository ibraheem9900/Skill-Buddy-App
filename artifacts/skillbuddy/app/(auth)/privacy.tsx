import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, Layout } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import LogoImage from '@/components/LogoImage';
import OnboardingProgress from '@/components/OnboardingProgress';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, PrimaryButton, useGlass } from '@/components/ui';

export default function OnboardingPrivacy() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const g = useGlass();
  const [expanded, setExpanded] = useState(false);

  return (
    <SafeScreen>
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
            {t('onb_privacy_title')}
          </Text>
          <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('onb_privacy_desc')}</Text>
        </Animated.View>

        {/* Privacy points — staggered slide-in */}
        <View style={styles.pointsWrap}>
          {[
            { icon: 'lock' as const, titleKey: 'onb_privacy_point_1' as const, descKey: 'onb_privacy_point_1_desc' as const },
            { icon: 'eye-off' as const, titleKey: 'onb_privacy_point_2' as const, descKey: 'onb_privacy_point_2_desc' as const },
            { icon: 'check-circle' as const, titleKey: 'onb_privacy_point_3' as const, descKey: 'onb_privacy_point_3_desc' as const },
          ].map((p, i) => (
            <Animated.View key={p.titleKey} entering={FadeInDown.delay(160 + i * 70).duration(300)}>
              <View
                style={[styles.pointRow, { backgroundColor: g.flatFill, borderColor: g.border }]}
              >
                <View style={[styles.pointIcon, { backgroundColor: c.primaryLight }]}>
                  <Feather name={p.icon} size={20} color={c.primary} />
                </View>
                <View style={styles.pointText}>
                  <Text style={[styles.pointTitle, { color: c.text }]}>{t(p.titleKey)}</Text>
                  <Text style={[styles.pointDesc, { color: c.mutedForeground }]}>{t(p.descKey)}</Text>
                </View>
              </View>
            </Animated.View>
          ))}
        </View>

        {/* Expandable full policy */}
        <Animated.View entering={FadeInDown.delay(340).duration(300)}>
          <PressableScale
            onPress={() => setExpanded(!expanded)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={t('onb_privacy_view_full')}
          >
            <View style={[styles.expandBtn, { borderColor: g.border, backgroundColor: g.flatFill }]}>
              <Text style={[styles.expandText, { color: c.primary }]}>
                {t('onb_privacy_view_full')}
              </Text>
              <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={c.primary} />
            </View>
          </PressableScale>

          {expanded && (
            <Animated.View
              layout={Layout.springify()}
              style={[styles.policyBox, { backgroundColor: g.flatFill, borderColor: g.border }]}
            >
              <Text style={[styles.policyText, { color: c.mutedForeground }]}>
                SkillBuddy OÜ collects and processes personal data solely to provide our services. We collect your name, email, phone number, and location to match you with service providers. Payment data is processed by our PCI-compliant payment partners and never stored on our servers.
                {'\n\n'}
                We do not sell or share your personal data with third parties for marketing purposes. Your data is encrypted in transit and at rest. You may request data deletion at any time by contacting support@skillbuddy.ee.
                {'\n\n'}
                We use cookies and analytics to improve the app experience. You can opt out of analytics in Settings. For full details, visit skillbuddy.ee/privacy.
              </Text>
            </Animated.View>
          )}
        </Animated.View>
      </ScrollView>

      {/* Bottom: progress dots + Next, above the system bar */}
      <Animated.View entering={FadeInUp.delay(320).duration(320)} style={styles.bottomWrap}>
        <GlassCard blur contentStyle={styles.bottomBar}>
          <OnboardingProgress total={4} current={2} activeColor={c.primary} inactiveColor={c.border} />
          <PrimaryButton
            label={t('onb_next')}
            onPress={() => router.push('/(auth)/language-select' as any)}
          />
        </GlassCard>
      </Animated.View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 22, alignItems: 'center' },
  logoWrap: { alignItems: 'center', marginBottom: 24 },
  textWrap: { alignItems: 'center', marginBottom: 24, paddingHorizontal: 4 },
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
    padding: 14,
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
  pointTitle: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginBottom: 2 },
  pointDesc: { fontFamily: 'Manrope_400Regular', fontSize: 12.5, lineHeight: 17 },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
  },
  expandText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  policyBox: {
    marginTop: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  policyText: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 20 },
  bottomWrap: { paddingHorizontal: 22, paddingBottom: 10 },
  bottomBar: { padding: 16, gap: 16 },
});
