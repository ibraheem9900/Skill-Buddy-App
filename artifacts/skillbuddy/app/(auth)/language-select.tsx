import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage, LanguageCode } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import LogoImage from '@/components/LogoImage';
import OnboardingProgress from '@/components/OnboardingProgress';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, PrimaryButton, useGlass } from '@/components/ui';

type Lang = { code: LanguageCode; name: string; flag: string };

const LANGS: Lang[] = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'de', name: 'Deutsch', flag: '🇩🇪' },
  { code: 'et', name: 'Eesti', flag: '🇪🇪' },
  { code: 'lv', name: 'Latviešu', flag: '🇱🇻' },
  { code: 'lt', name: 'Lietuvių', flag: '🇱🇹' },
];

export default function OnboardingLanguageSelect() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const { setOnboardingSeen } = useAuth();
  const g = useGlass();

  const handleSelect = (code: LanguageCode) => {
    setLanguage(code);
  };

  return (
    <SafeScreen>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: spacing.top + 40, paddingBottom: spacing.bottom },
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
            {t('onb_lang_title')}
          </Text>
          <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('onb_lang_subtitle')}</Text>
        </Animated.View>

        {/* Language list — staggered slide-in, every row a press-animated glass row */}
        <View style={styles.langList}>
          {LANGS.map((lang, i) => {
            const isSelected = language === lang.code;
            return (
              <Animated.View key={lang.code} entering={FadeInDown.delay(160 + i * 60).duration(300)}>
                <PressableScale
                  onPress={() => handleSelect(lang.code)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={lang.name}
                >
                  <View
                    style={[
                      styles.langItem,
                      {
                        backgroundColor: isSelected ? c.primaryLight : g.flatFill,
                        borderColor: isSelected ? c.primary : g.border,
                      },
                    ]}
                  >
                    <Text style={styles.langFlag}>{lang.flag}</Text>
                    <Text
                      style={[
                        styles.langName,
                        {
                          color: isSelected ? c.primary : c.text,
                          fontFamily: isSelected ? 'Manrope_600SemiBold' : 'Manrope_500Medium',
                        },
                      ]}
                    >
                      {lang.name}
                    </Text>
                    {isSelected && <Feather name="check-circle" size={22} color={c.primary} />}
                  </View>
                </PressableScale>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>

      {/* Bottom: progress dots + Next, inside a glass bar above the system bar */}
      <Animated.View entering={FadeInUp.delay(280).duration(320)} style={styles.bottomWrap}>
        <GlassCard blur contentStyle={styles.bottomBar}>
          <OnboardingProgress
            total={4}
            current={3}
            activeColor={c.primary}
            inactiveColor={c.border}
          />
          <PrimaryButton
            label={t('onb_next')}
            onPress={async () => {
              await setOnboardingSeen();
              router.replace('/(auth)/choice' as any);
            }}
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
  langList: { width: '100%', gap: 12 },
  langItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  langFlag: { fontSize: 26 },
  langName: { flex: 1, fontSize: 16 },
  bottomWrap: { paddingHorizontal: 22, paddingBottom: 10 },
  bottomBar: { padding: 16, gap: 16 },
});
