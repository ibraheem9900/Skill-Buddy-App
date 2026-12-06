import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import PressableScale from '@/components/PressableScale';
import { GlassCard, IconButton, PrimaryButton } from '@/components/ui';

export default function VerifyEmailScreen() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  return (
    <SafeScreen>
      <View
        style={[
          styles.screen,
          { paddingTop: spacing.top, paddingBottom: spacing.bottom },
        ]}
      >
        <IconButton
          icon="arrow-left"
          onPress={() => router.back()}
          accessibilityLabel={t('login_a11y_back')}
        />
        <Animated.View entering={FadeInDown.duration(350)} style={styles.content}>
          <GlassCard blur variant="elevated" contentStyle={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: c.primaryLight }]}>
              <Feather name="mail" size={48} color={c.primary} />
            </View>
            <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
              {t('ve_title')}
            </Text>
            <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('ve_subtitle')}</Text>
            <View style={[styles.infoBox, { backgroundColor: c.primaryLight }]}>
              <Feather name="info" size={16} color={c.primary} />
              <Text style={[styles.infoText, { color: c.primary }]}>{t('ve_info')}</Text>
            </View>
            <PrimaryButton
              label={t('ve_back')}
              onPress={() => router.replace('/(auth)/login')}
              style={styles.full}
            />
            <PressableScale
              onPress={() => {}}
              containerStyle={styles.resendWrap}
              accessibilityRole="button"
              accessibilityLabel={t('ve_resend')}
            >
              <Text style={[styles.resendText, { color: c.primary }]}>{t('ve_resend')}</Text>
            </PressableScale>
          </GlassCard>
        </Animated.View>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 22 },
  content: { flex: 1, justifyContent: 'center' },
  card: { padding: 24, alignItems: 'center', gap: 16 },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 24, textAlign: 'center' },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 14, textAlign: 'center', lineHeight: 21 },
  infoBox: { flexDirection: 'row', gap: 10, borderRadius: 14, padding: 14, alignItems: 'flex-start' },
  infoText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  full: { alignSelf: 'stretch', marginTop: 4 },
  resendWrap: { paddingVertical: 8 },
  resendText: { fontFamily: 'Manrope_500Medium', fontSize: 14 },
});
