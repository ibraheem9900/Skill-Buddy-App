import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { authApi } from '@/services/api';
import LogoImage from '@/components/LogoImage';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { GlassCard, GlassInput, IconButton, PrimaryButton, useGlass } from '@/components/ui';

// Same rule as the Signup screen: min 8 chars, uppercase + lowercase + number
// (matches onb_err_password_weak), max 128 per the API schema.
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;

/**
 * Set New Password screen — completes the forgot-password flow.
 *
 * Token sources (in order):
 *  1. Deep link: the email's reset link opens skillbuddy://reset-password?token=...
 *     (expo-router maps query params into useLocalSearchParams automatically)
 *  2. Manual entry: the user pastes the token from the email.
 */
export default function ResetPasswordScreen() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const g = useGlass();

  // Deep-link token: expo-router exposes ?token= from the link URL here.
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const deepLinkToken = Array.isArray(params.token) ? params.token[0] : params.token;

  const [manualToken, setManualToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const token = (deepLinkToken || manualToken).trim();

  const clearError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const handleReset = async () => {
    if (loading || succeeded) return;
    setFormError(null);

    // ---- Client-side validation (before any network call) ----
    const errors: Record<string, string> = {};
    if (!token) errors.token = t('rp_err_token_required');
    if (!password) errors.password = t('rp_err_required');
    else if (!PASSWORD_RE.test(password)) errors.password = t('onb_err_password_weak');
    if (!confirmPassword) errors.confirmPassword = t('rp_err_required');
    else if (password && confirmPassword && password !== confirmPassword)
      errors.confirmPassword = t('onb_err_confirm_password');

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    setFieldErrors({});
    try {
      // POST /api/v1/auth/reset-password — public endpoint, token in the body
      // is the authorization. No Authorization header is attached.
      const res = await authApi.resetPassword({ token, password, confirm_password: confirmPassword });
      // Don't auto-login: token + password locals die with this screen, and
      // the success state only navigates onward to Login.
      setPassword('');
      setConfirmPassword('');
      setManualToken('');
      setSucceeded(true);
      void res; // message not displayed verbatim — app copy below is used
    } catch (err: any) {
      const status = err?.response?.status;
      if (!err?.response) {
        setFormError(t('rp_err_network'));
      } else if (status === 401) {
        // Confirmed live: {"detail":"Invalid token."} — expired/used/garbage
        setFormError(t('rp_err_token_invalid'));
      } else if (status === 422) {
        // Pydantic detail[].input echoes submitted values — never log it raw.
        const detail = err.response.data?.detail;
        const fields: Record<string, string> = {};
        let general: string | null = null;
        if (Array.isArray(detail)) {
          for (const d of detail) {
            const field = Array.isArray(d?.loc) ? String(d.loc[d.loc.length - 1]) : null;
            const msg = typeof d?.msg === 'string' ? d.msg : '';
            const clean = msg.startsWith('Value error, ') ? msg.slice('Value error, '.length) : msg;
            if (field === 'password') fields.password = clean || t('onb_err_password_weak');
            else if (field === 'confirm_password') fields.confirmPassword = clean || t('onb_err_confirm_password');
            else if (field === 'token') { setFormError(t('rp_err_token_invalid')); return; }
            else if (field === 'body' && /passwords do not match/i.test(clean))
              fields.confirmPassword = clean; // body-level rule → anchor to confirm field
            else general = clean || general || t('rp_err_generic');
          }
        } else {
          general = t('rp_err_generic');
        }
        if (Object.keys(fields).length) setFieldErrors(fields);
        if (general && !Object.keys(fields).length) setFormError(general);
      } else {
        setFormError(t('rp_err_generic'));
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
        {/* Back arrow — hidden once succeeded so the confirmation is the only way forward */}
        {!succeeded && (
          <View style={styles.backWrap}>
            <IconButton
              icon="arrow-left"
              onPress={() => router.back()}
              accessibilityLabel={t('login_a11y_back')}
            />
          </View>
        )}

        {succeeded ? (
          <Animated.View entering={FadeInDown.duration(320)} style={styles.sentWrap}>
            <GlassCard blur variant="elevated" contentStyle={styles.sentCard}>
              <View style={[styles.iconCircle, { backgroundColor: c.primaryLight }]}>
                <Feather name="check-circle" size={44} color={c.primary} />
              </View>
              <Text style={[styles.title, { color: c.text }]}>{t('rp_success_title')}</Text>
              <Text style={[styles.subtitle, { color: c.mutedStrong }]}>{t('rp_success_msg')}</Text>
              <PrimaryButton
                label={t('rp_back_login')}
                onPress={() => router.replace('/(auth)/login' as any)}
                style={styles.full}
              />
            </GlassCard>
          </Animated.View>
        ) : (
          <>
            {/* Header: text left, logo right */}
            <Animated.View entering={FadeInDown.duration(320)} style={styles.headerRow}>
              <View style={styles.headerText}>
                <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
                  {t('rp_title')}
                </Text>
                <Text style={[styles.subtitle, { color: c.mutedStrong }]} numberOfLines={3}>
                  {t('rp_subtitle')}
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

            {/* General error banner (invalid/expired token, network, unmapped 422) */}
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
                {/* Reset token — pre-filled from deep link when present */}
                <GlassInput
                  label={t('rp_token_label')}
                  icon="key"
                  placeholder={t('rp_token_placeholder')}
                  value={token}
                  onChangeText={(v) => {
                    setManualToken(v);
                    clearError('token');
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                  returnKeyType="next"
                  error={fieldErrors.token}
                />
                {!!deepLinkToken && !fieldErrors.token && (
                  <Text style={[styles.helper, { color: c.mutedForeground }]}>
                    {t('rp_token_from_link')}
                  </Text>
                )}

                <GlassInput
                  label={t('rp_password_label')}
                  icon="lock"
                  placeholder="••••••••••••"
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    clearError('password');
                  }}
                  passwordToggle
                  autoCapitalize="none"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  editable={!loading}
                  returnKeyType="next"
                  error={fieldErrors.password}
                />

                <GlassInput
                  label={t('rp_confirm_label')}
                  icon="lock"
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChangeText={(v) => {
                    setConfirmPassword(v);
                    clearError('confirmPassword');
                  }}
                  passwordToggle
                  autoCapitalize="none"
                  autoComplete="new-password"
                  textContentType="newPassword"
                  editable={!loading}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleReset();
                  }}
                  error={fieldErrors.confirmPassword}
                />

                <PrimaryButton
                  label={t('rp_submit')}
                  onPress={handleReset}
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
  sentWrap: { flex: 1, justifyContent: 'center' },
  sentCard: { padding: 24, alignItems: 'center', gap: 14 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  full: { alignSelf: 'stretch' },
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
  helper: { fontFamily: 'Manrope_400Regular', fontSize: 12, marginTop: 5 },
});
