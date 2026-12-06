import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import LogoImage from '@/components/LogoImage';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, PrimaryButton, SecondaryButton, useGlass } from '@/components/ui';

export default function ChoiceScreen() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const g = useGlass();

  return (
    <SafeScreen>
      <View style={[styles.container, { paddingTop: spacing.top, paddingBottom: spacing.bottom }]}>
        {/* Top spacer to push content down */}
        <View style={styles.center}>
          <Animated.View entering={FadeInDown.delay(80).duration(320)} style={styles.logoWrap}>
            <LogoImage variant={g.isDark ? 'light' : 'green'} height={48} animateOnMount={false} />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(140).duration(320)} style={styles.titleWrap}>
            <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
              {t('onb_choice_title')}
            </Text>
            <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('onb_choice_subtitle')}</Text>
          </Animated.View>
        </View>

        {/* Bottom actions inside one glass card */}
        <Animated.View entering={FadeInUp.delay(200).duration(320)}>
          <GlassCard blur contentStyle={styles.actions}>
            <PrimaryButton
              label={t('onb_choice_login')}
              onPress={() => router.push('/(auth)/login')}
            />
            <SecondaryButton
              label={t('onb_choice_signup')}
              onPress={() => router.push('/(auth)/signup')}
            />
          </GlassCard>
        </Animated.View>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 22 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  logoWrap: { alignItems: 'center', marginBottom: 28 },
  titleWrap: { alignItems: 'center', paddingHorizontal: 8 },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 27,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  actions: { padding: 16, gap: 12 },
});
