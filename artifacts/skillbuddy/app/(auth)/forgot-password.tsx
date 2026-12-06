import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import LogoImage from '@/components/LogoImage';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, GlassInput, IconButton, PrimaryButton, useGlass } from '@/components/ui';
import { authApi } from '@/services/api';

// Same email-format rule as the Signup screen — catches bad input before the
// API call so a 422 from the backend is a rare edge case, not the norm.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordScreen() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const g = useGlass();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSend = async () => {
    if (loading) return;
    setFormError(null);

    // ---- Client-side validation (before any network call) ----
    if (!email.trim()) {
      setEmailError(t('fp_err_email'));
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setEmailError(t('fp_err_email_invalid'));
      return;
    }

    setLoading(true);
    setEmailError(null);
    try {
      // POST /api/v1/auth/forgot-password — the backend answers 200 with a
      // generic message whether or not the account exists, so the
      // confirmation below never reveals account existence either.
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err: any) {
      const status = err?.response?.status;
      if (!err?.response) {
        // Timeout (ECONNABORTED) or offline (Network Error)
        setFormError(t('fp_err_network'));
      } else if (status === 422) {
        // Map a field-level 422 back to the email input; keep the raw
        // detail array in the console once for debugging.
        const detail = err.response.data?.detail;
        console.warn('[forgot-password] validation error:', detail);
        const emailDetail = Array.isArray(detail)
          ? detail.find((d: any) => Array.isArray(d?.loc) && d.loc[d.loc.length - 1] === 'email')
          : null;
        if (emailDetail) setEmailError(t('fp_err_email_invalid'));
        else setFormError(t('fp_err_send'));
      } else {
        setFormError(t('fp_err_send'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeScreen>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.container,
          { paddingTop: spacing.top, paddingBottom: spacing.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={60}
        style={{ flex: 1 }}
      >
        {/* Back to Sign In */}
        <View style={styles.backWrap}>
          <IconButton
            icon="arrow-left"
            onPress={() => router.back()}
            accessibilityLabel={t('login_a11y_back')}
          />
        </View>

        {sent ? (
          <Animated.View entering={FadeInDown.duration(320)} style={styles.sentWrap}>
            <GlassCard blur variant="elevated" contentStyle={styles.sentCard}>
              <View style={[styles.iconCircle, { backgroundColor: c.primaryLight }]}>
                <Feather name="check-circle" size={44} color={c.primary} />
              </View>
              <Text style={[styles.title, { color: c.text }]}>{t('fp_check_email')}</Text>
              <Text style={[styles.subtitle, { color: c.mutedStrong }]}>
                {t('fp_sent', { email: email.trim() })}
              </Text>
              <PrimaryButton
                label={t('fp_back_login')}
                onPress={() => router.replace('/(auth)/login' as any)}
                style={styles.full}
              />
              {/* Manual path to the reset screen — for when the email link doesn't
                  open the app; the token is normally pre-filled via deep link. */}
              <PressableScale
                onPress={() => router.push('/(auth)/reset-password' as any)}
                hitSlop={8}
                accessibilityRole="link"
                accessibilityLabel={t('fp_open_reset')}
              >
                <Text style={[styles.sentLink, { color: c.primary }]}>{t('fp_open_reset')}</Text>
              </PressableScale>
            </GlassCard>
          </Animated.View>
        ) : (
          <>
            {/* Header: text left, logo right */}
            <Animated.View entering={FadeInDown.duration(320)} style={styles.headerRow}>
              <View style={styles.headerText}>
                <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
                  {t('fp_title')}
                </Text>
                <Text style={[styles.subtitle, { color: c.mutedStrong }]} numberOfLines={3}>
                  {t('fp_subtitle')}
                </Text>
              </View>
              <View
                style={styles.logoBox}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                <LogoImage variant={g.isDark ? 'light' : 'green'} height={34} animateOnMount={false} />
              </View>
            </Animated.View>

            {/* General error banner (network / server errors) */}
            {!!formError && (
              <Animated.View
                entering={FadeIn.duration(200)}
                style={[styles.errorBanner, { backgroundColor: g.flatFill, borderColor: c.destructive }]}
              >
                <Feather name="alert-circle" size={16} color={c.destructive} />
                <Text style={[styles.errorBannerText, { color: c.destructive }]}>{formError}</Text>
              </Animated.View>
            )}

            <Animated.View entering={FadeInDown.delay(80).duration(320)}>
              <GlassCard blur contentStyle={styles.card}>
                <GlassInput
                  label={t('fp_email_label')}
                  icon="mail"
                  placeholder="you@email.com"
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    if (emailError) setEmailError(null);
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSend();
                  }}
                  editable={!loading}
                  error={emailError}
                />
                <PrimaryButton
                  label={t('fp_send')}
                  onPress={handleSend}
                  loading={loading}
                  style={styles.cardButton}
                />
              </GlassCard>
            </Animated.View>
          </>
        )}
      </KeyboardAwareScrollViewCompat>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 20 },
  backWrap: { marginBottom: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  headerText: { flex: 1 },
  logoBox: { width: 76, alignItems: 'flex-end' },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 25,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 13.5,
    lineHeight: 19,
  },
  sentWrap: { flex: 1, justifyContent: 'center' },
  sentCard: { padding: 24, alignItems: 'center', gap: 14 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { alignSelf: 'stretch' },
  sentLink: { fontFamily: 'Manrope_500Medium', fontSize: 14, paddingVertical: 8 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 18 },
  card: { padding: 18 },
  cardButton: { marginTop: 16 },
});
