import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import LogoImage from '@/components/LogoImage';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { AppleMark, GoogleMark } from '@/components/BrandMarks';
import { GlassCard, GlassInput, IconButton, PrimaryButton, SecondaryButton, useGlass } from '@/components/ui';
import { authApi } from '@/services/api';
import { PRIVACY_VERSION, TERMS_VERSION } from '@/config/legal';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Map API field names (from 422 detail[].loc) to our state keys. */
const FIELD_TO_STATE: Record<string, string> = {
  email: 'email',
  personal_code: 'personalCode',
  first_name: 'firstName',
  last_name: 'lastName',
  password: 'password',
  confirm_password: 'confirmPassword',
};

/** Pull field-level + general messages out of a 422/4xx response body. */
function extractApiErrors(err: any): { fields: Record<string, string>; general: string | null } {
  const detail = err?.response?.data?.detail;
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {};
    const general: string[] = [];
    for (const d of detail) {
      const apiField = Array.isArray(d?.loc) ? String(d.loc[d.loc.length - 1]) : null;
      const msg = typeof d?.msg === 'string' ? d.msg : 'Invalid value.';
      // Pydantic wraps business-rule errors as "Value error, <message>" —
      // strip the prefix so users see a clean message.
      const clean = msg.startsWith('Value error, ') ? msg.slice('Value error, '.length) : msg;
      const stateKey = apiField ? FIELD_TO_STATE[apiField] : undefined;
      if (stateKey) fields[stateKey] = clean.charAt(0).toUpperCase() + clean.slice(1);
      else general.push(clean);
    }
    return { fields, general: general.length ? general.join('\n') : null };
  }
  if (typeof detail === 'string') {
    // e.g. 400 {"detail":"Email already registered."} — anchor it to the
    // email field when the message clearly refers to it.
    if (/email/i.test(detail)) return { fields: { email: detail }, general: null };
    return { fields: {}, general: detail };
  }
  const message = err?.response?.data?.message;
  if (typeof message === 'string') return { fields: {}, general: message };
  return { fields: {}, general: null };
}

export default function SignupScreen() {
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { signup } = useAuth();
  const g = useGlass();
  const isDark = g.isDark;

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [personalCode, setPersonalCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const clearError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const handleSignup = async () => {
    if (loading) return;
    setFormError(null);

    // ---- Client-side validation (before any network call) ----
    const errors: Record<string, string> = {};
    if (!firstName.trim()) errors.firstName = t('signup_err_required');
    if (!lastName.trim()) errors.lastName = t('signup_err_required');
    if (!email.trim()) errors.email = t('signup_err_required');
    else if (!EMAIL_RE.test(email.trim())) errors.email = 'Please enter a valid email address.';
    if (!personalCode.trim()) errors.personalCode = t('signup_err_required');
    if (!password) errors.password = t('signup_err_required');
    else if (password.length < 8) errors.password = t('signup_err_password');
    if (!confirmPassword) errors.confirmPassword = t('signup_err_required');
    else if (password && confirmPassword && password !== confirmPassword)
      errors.confirmPassword = t('signup_err_confirm');

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    if (!agreed) {
      setFormError(t('signup_err_terms'));
      return;
    }

    setLoading(true);
    setFieldErrors({});
    try {
      // POST /api/v1/auth/signup — creates the account and starts email
      // verification. No tokens are returned or stored here.
      await signup({
        email: email.trim(),
        personal_code: personalCode.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        password,
        confirm_password: confirmPassword,
      });
      // Item 17 — record the acceptance (versions + timestamp) on the backend.
      // Best-effort: the account already exists, so a failure here must not
      // block verification (the branch that stores it may not be deployed yet).
      try {
        await authApi.recordSignupConsent({
          terms_version: TERMS_VERSION,
          privacy_version: PRIVACY_VERSION,
          accepted: true,
        });
      } catch {
        // no-op: see docs/backend-patches/part1.md
      }
      // Account created → show the "check your email" confirmation screen.
      router.push('/(auth)/verify-email' as any);
    } catch (err: any) {
      const status = err?.response?.status;
      if (!err?.response) {
        // Timeout (ECONNABORTED) or offline (Network Error)
        setFormError(t('signup_err_network'));
      } else if (status === 422 || (status && status >= 400 && status < 500)) {
        const { fields, general } = extractApiErrors(err);
        setFieldErrors(fields);
        setFormError(general);
      } else {
        setFormError(t('signup_failed_msg'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      Alert.alert('Google Sign-In', 'Google Sign-In will be available once the OAuth client is configured.');
    } catch {
      Alert.alert(t('onb_google_error'));
    } finally {
      setLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setLoading(true);
    try {
      Alert.alert('Apple Sign-In', 'Apple Sign-In will be available once configured.');
    } catch {
      Alert.alert(t('onb_apple_error'));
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
        {/* Back to choice screen */}
        <View style={styles.backWrap}>
          <IconButton
            icon="arrow-left"
            onPress={() => router.replace('/(auth)/choice' as any)}
            accessibilityLabel={t('login_a11y_back')}
          />
        </View>

        {/* Header: copy left, logo right */}
        <Animated.View entering={FadeInDown.duration(320)} style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: c.text }]} maxFontSizeMultiplier={1.3}>
              {t('onb_signup_title')}
            </Text>
            <Text
              style={[styles.subtitle, { color: c.mutedStrong }]}
              numberOfLines={3}
              maxFontSizeMultiplier={1.2}
            >
              {t('onb_signup_subtitle')}
            </Text>
          </View>
          <View
            style={styles.logoBox}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <LogoImage variant={isDark ? 'light' : 'green'} height={34} animateOnMount={false} />
          </View>
        </Animated.View>

        {/* General error banner (network errors, terms gate, unmapped API errors) */}
        {!!formError && (
          <Animated.View
            entering={FadeIn.duration(200)}
            style={[styles.errorBanner, { backgroundColor: g.flatFill, borderColor: c.destructive }]}
          >
            <Feather name="alert-circle" size={16} color={c.destructive} />
            <Text style={[styles.errorBannerText, { color: c.destructive }]}>{formError}</Text>
          </Animated.View>
        )}

        {/* One glass card holding every field and the primary action */}
        <Animated.View entering={FadeInDown.delay(80).duration(320)}>
          <GlassCard blur variant="elevated" contentStyle={styles.card}>
            <GlassInput
              label={t('onb_signup_first_name')}
              icon="user"
              placeholder={t('onb_signup_first_name')}
              value={firstName}
              onChangeText={(v) => {
                setFirstName(v);
                clearError('firstName');
              }}
              autoCapitalize="words"
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="next"
              error={fieldErrors.firstName}
            />
            <GlassInput
              label={t('onb_signup_last_name')}
              icon="user"
              placeholder={t('onb_signup_last_name')}
              value={lastName}
              onChangeText={(v) => {
                setLastName(v);
                clearError('lastName');
              }}
              autoCapitalize="words"
              autoComplete="family-name"
              textContentType="familyName"
              returnKeyType="next"
              error={fieldErrors.lastName}
            />
            <GlassInput
              label={t('onb_signup_email')}
              icon="mail"
              placeholder="example@email.com"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                clearError('email');
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              error={fieldErrors.email}
            />
            <GlassInput
              label={t('onb_signup_personal_code')}
              icon="credit-card"
              placeholder={t('onb_signup_personal_code')}
              value={personalCode}
              onChangeText={(v) => {
                setPersonalCode(v);
                clearError('personalCode');
              }}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              error={fieldErrors.personalCode}
            />
            <GlassInput
              label={t('onb_signup_password')}
              icon="lock"
              placeholder="••••••••••••"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                clearError('password');
              }}
              passwordToggle
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              error={fieldErrors.password}
            />
            <GlassInput
              label={t('onb_signup_confirm_password')}
              icon="lock"
              placeholder="••••••••••••"
              value={confirmPassword}
              onChangeText={(v) => {
                setConfirmPassword(v);
                clearError('confirmPassword');
              }}
              passwordToggle
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              error={fieldErrors.confirmPassword}
            />

            {/* Item 17 — required consent; both documents are tappable links and
                the button stays disabled until it is ticked. */}
            <View style={styles.termsRow}>
              <PressableScale
                onPress={() => {
                  setAgreed(!agreed);
                  if (!agreed) setFormError(null);
                }}
                containerStyle={styles.checkboxTouch}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreed }}
                accessibilityLabel={t('signup_consent_prefix')}
              >
                <View
                  style={[
                    styles.checkbox,
                    { borderColor: agreed ? c.primary : g.fieldBorder },
                    agreed && { backgroundColor: c.primary },
                  ]}
                >
                  {agreed && <Feather name="check" size={12} color={c.primaryForeground} />}
                </View>
              </PressableScale>
              <View style={styles.termsBody}>
                <Text style={[styles.termsText, { color: c.text }]}>
                  {t('signup_consent_prefix')}
                </Text>
                <View style={styles.termsLinks}>
                  <PressableScale
                    onPress={() => router.push('/profile/legal?type=terms' as any)}
                    hitSlop={8}
                    accessibilityRole="link"
                  >
                    <Text style={[styles.termsLink, { color: c.primary }]}>{t('profile_terms')}</Text>
                  </PressableScale>
                  <Text style={[styles.termsText, { color: c.text }]}>{t('signup_consent_and')}</Text>
                  <PressableScale
                    onPress={() => router.push('/profile/legal?type=privacy' as any)}
                    hitSlop={8}
                    accessibilityRole="link"
                  >
                    <Text style={[styles.termsLink, { color: c.primary }]}>
                      {t('settings_privacy_policy')}
                    </Text>
                  </PressableScale>
                </View>
              </View>
            </View>

            <PrimaryButton
              label={t('onb_signup_create')}
              onPress={handleSignup}
              loading={loading}
              disabled={!agreed}
            />
          </GlassCard>
        </Animated.View>

        {/* Divider */}
        <Animated.View entering={FadeInDown.delay(140).duration(300)} style={styles.divider}>
          <View style={[styles.divLine, { backgroundColor: c.border }]} />
          <Text style={[styles.divText, { color: c.mutedForeground }]}>{t('onb_choice_or')}</Text>
          <View style={[styles.divLine, { backgroundColor: c.border }]} />
        </Animated.View>

        {/* Full-width social buttons — real brand marks */}
        <Animated.View entering={FadeInDown.delay(180).duration(320)} style={styles.socialCol}>
          <SecondaryButton
            label={t('onb_continue_google')}
            onPress={handleGoogleSignIn}
            disabled={loading}
            leading={<GoogleMark size={20} />}
          />
          <SecondaryButton
            label={t('onb_continue_apple')}
            onPress={handleAppleSignIn}
            disabled={loading}
            leading={<AppleMark size={22} color={isDark ? '#FFFFFF' : '#000000'} />}
          />
        </Animated.View>

        {/* Switch to login */}
        <Animated.View entering={FadeInDown.delay(220).duration(300)} style={styles.switchRow}>
          <Text style={[styles.switchText, { color: c.mutedStrong }]}>
            {t('onb_login_have_account')}
          </Text>
          <PressableScale
            onPress={() => router.replace('/(auth)/login' as any)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={t('onb_login_signin_link')}
          >
            <Text style={[styles.switchLink, { color: c.primary }]}>
              {t('onb_login_signin_link')}
            </Text>
          </PressableScale>
        </Animated.View>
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
  title: { fontFamily: 'Manrope_700Bold', fontSize: 25, marginBottom: 6 },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 13.5, lineHeight: 19 },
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
  card: { padding: 18, gap: 4 },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 16, marginTop: 10 },
  checkboxTouch: { paddingTop: 1 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsBody: { flex: 1 },
  termsText: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 18 },
  termsLinks: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  termsLink: { fontFamily: 'Manrope_600SemiBold', fontSize: 13, textDecorationLine: 'underline' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22, marginBottom: 18 },
  divLine: { flex: 1, height: 1 },
  divText: { fontFamily: 'Manrope_400Regular', fontSize: 12 },
  socialCol: { gap: 12, marginBottom: 24 },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' },
  switchText: { fontFamily: 'Manrope_400Regular', fontSize: 14 },
  switchLink: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
});
