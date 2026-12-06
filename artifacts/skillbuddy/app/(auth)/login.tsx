import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import LogoImage from '@/components/LogoImage';
import PressableScale from '@/components/PressableScale';
import SafeScreen, { useSafeAreaSpacing } from '@/components/SafeScreen';
import { AppleMark, GoogleMark } from '@/components/BrandMarks';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import useReduceMotion from '@/components/tabBar/useReduceMotion';

interface FieldErrors {
  email?: string;
  password?: string;
}

function validateEmail(email: string): string | undefined {
  if (!email.trim()) return 'onb_err_email_required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'onb_err_email_invalid';
  return undefined;
}

/**
 * Sign-IN validation is presence only.
 *
 * The strength policy (length + upper/lower/digit) belongs to the screens that
 * SET a password (signup, reset, change). Enforcing it here locks out every
 * existing account whose password predates the policy — including the live test
 * account behind the whole probe suite — even though the backend accepts it, so
 * the only authority on a sign-in password is the backend's own answer.
 */
function validatePassword(pw: string): string | undefined {
  if (!pw) return 'onb_err_password_required';
  return undefined;
}

/** Android needs an explicit blur method for expo-blur to actually blur. */
const ANDROID_BLUR = { experimentalBlurMethod: 'dimezisBlurView' } as any;

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const spacing = useSafeAreaSpacing();
  const router = useRouter();
  const { colors: c, theme } = useTheme();
  const { t } = useLanguage();
  const { login } = useAuth();
  const reduceMotion = useReduceMotion();
  const isDark = theme === 'dark';
  const canGoBack = typeof router.canGoBack === 'function' ? router.canGoBack() : false;

  const passwordRef = useRef<TextInput>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);

  // Gentle header/card entrance (≤350 ms), native driver.
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      enter.setValue(1);
      return;
    }
    Animated.timing(enter, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enter, reduceMotion]);

  const enterStyle = {
    opacity: enter,
    transform: [
      { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
    ],
  };

  const validateField = useCallback((field: keyof FieldErrors, value: string) => {
    setErrors((prev) => {
      const next = { ...prev };
      if (field === 'email') next.email = validateEmail(value);
      else if (field === 'password') next.password = validatePassword(value);
      return next;
    });
  }, []);

  const markTouched = (field: string) => setTouched((p) => ({ ...p, [field]: true }));

  const handleLogin = async () => {
    if (loading) return;
    const emailErr = validateEmail(email);
    const pwErr = validatePassword(password);
    setErrors({ email: emailErr, password: pwErr });
    setTouched({ email: true, password: true });
    if (emailErr || pwErr) return;

    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      const msg = err?.response?.data?.detail ?? t('login_failed_invalid');
      Alert.alert(t('login_failed'), typeof msg === 'string' ? msg : t('login_failed_invalid'));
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

  const fieldError = (field: keyof FieldErrors) => {
    if (!touched[field] || !errors[field]) return null;
    return (
      <View style={styles.errorRow}>
        <Feather name="alert-circle" size={13} color={c.destructive} />
        <Text style={[styles.errorText, { color: c.destructive }]}>{t(errors[field]! as any)}</Text>
      </View>
    );
  };

  // Glass tokens, resolved per theme so contrast survives dark mode.
  const glass = {
    cardFill: isDark ? 'rgba(18, 26, 24, 0.55)' : 'rgba(255, 255, 255, 0.55)',
    border: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.85)',
    highlight: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.95)',
    field: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.68)',
    fieldBorder: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(43, 121, 92, 0.16)',
    social: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.8)',
  };

  const fieldBorder = (field: string, hasError?: boolean) =>
    hasError ? c.destructive : focusedField === field ? c.primary : glass.fieldBorder;

  const blurTint = isDark ? 'dark' : 'light';

  return (
    <SafeScreen background={false}>
      <LinearGradient
        colors={isDark ? ['#05090A', '#0A0D0D', '#0C1713'] : ['#EAF7F0', '#F8F8F8', '#DFF1E8']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Blurred colour blobs behind the glass so the translucency is visible. */}
      <View pointerEvents="none" style={styles.blobLayer}>
        <View
          style={[
            styles.blob,
            {
              width: 220,
              height: 220,
              top: -60,
              right: -40,
              backgroundColor: isDark ? 'rgba(43,121,92,0.28)' : 'rgba(43,121,92,0.22)',
            },
          ]}
        />
        <View
          style={[
            styles.blob,
            {
              width: 180,
              height: 180,
              top: 210,
              left: -80,
              backgroundColor: isDark ? 'rgba(77,191,173,0.18)' : 'rgba(77,191,173,0.24)',
            },
          ]}
        />
        <View
          style={[
            styles.blob,
            {
              width: 240,
              height: 240,
              bottom: 40,
              right: -90,
              backgroundColor: isDark ? 'rgba(224,249,237,0.06)' : 'rgba(224,249,237,0.9)',
            },
          ]}
        />
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.container,
          { paddingTop: spacing.top, paddingBottom: spacing.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        style={{ flex: 1 }}
      >
        {canGoBack ? (
          <PressableScale
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              {
                backgroundColor: glass.social,
                borderColor: glass.border,
                shadowColor: c.shadowMd,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('login_a11y_back')}
          >
            <Feather name="arrow-left" size={20} color={c.text} />
          </PressableScale>
        ) : null}

        {/* Header: text left (shrinks/wraps), logo right (fixed). */}
        <Animated.View style={[styles.headerRow, enterStyle]}>
          <View style={styles.headerText}>
            <Text
              style={[styles.title, { color: c.text }]}
              maxFontSizeMultiplier={1.3}
              accessibilityRole="header"
            >
              {t('onb_login_title_web')}
            </Text>
            <Text
              style={[styles.subtitle, { color: c.mutedStrong }]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.2}
            >
              {t('onb_login_subtitle_web')}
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

        {/* One glass card: email, password + forgot, sign in. */}
        <Animated.View style={[styles.cardShadow, enterStyle, { shadowColor: c.shadowMd }]}>
          <BlurView
            intensity={Platform.OS === 'android' ? 55 : 40}
            tint={blurTint}
            style={[styles.card, { borderColor: glass.border }]}
            {...ANDROID_BLUR}
          >
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: glass.cardFill }]}
            />
            <View
              pointerEvents="none"
              style={[styles.topHighlight, { backgroundColor: glass.highlight }]}
            />
            <View style={styles.cardContent}>
              {/* Email */}
              <View style={styles.fieldWrap}>
                <Text style={[styles.label, { color: c.text }]}>{t('onb_login_email')}</Text>
                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: glass.field,
                      borderColor: fieldBorder('email', touched.email && !!errors.email),
                    },
                  ]}
                >
                  <Feather
                    name="mail"
                    size={18}
                    color={focusedField === 'email' ? c.primary : c.mutedForeground}
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={[styles.input, { color: c.text }]}
                    placeholder="you@email.com"
                    placeholderTextColor={c.mutedForeground}
                    value={email}
                    onChangeText={setEmail}
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => {
                      setFocusedField(null);
                      markTouched('email');
                      validateField('email', email);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    accessibilityLabel={t('onb_login_email')}
                  />
                </View>
                {fieldError('email')}
              </View>

              {/* Password */}
              <View style={styles.fieldWrap}>
                <View style={styles.passwordHeader}>
                  <Text style={[styles.label, { color: c.text }]}>{t('onb_login_password')}</Text>
                  <PressableScale
                    onPress={() => router.push('/(auth)/forgot-password')}
                    hitSlop={8}
                    accessibilityRole="link"
                    accessibilityLabel={t('onb_login_forgot')}
                  >
                    <Text style={[styles.forgotText, { color: c.primary }]}>
                      {t('onb_login_forgot')}
                    </Text>
                  </PressableScale>
                </View>
                <View
                  style={[
                    styles.inputRow,
                    {
                      backgroundColor: glass.field,
                      borderColor: fieldBorder('password', touched.password && !!errors.password),
                    },
                  ]}
                >
                  <Feather
                    name="lock"
                    size={18}
                    color={focusedField === 'password' ? c.primary : c.mutedForeground}
                    style={styles.inputIcon}
                  />
                  <TextInput
                    ref={passwordRef}
                    style={[styles.input, { color: c.text }]}
                    placeholder="••••••••••••"
                    placeholderTextColor={c.mutedForeground}
                    value={password}
                    onChangeText={setPassword}
                    onFocus={() => setFocusedField('password')}
                    onBlur={() => {
                      setFocusedField(null);
                      markTouched('password');
                      validateField('password', password);
                    }}
                    secureTextEntry={!showPassword}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void handleLogin();
                    }}
                    accessibilityLabel={t('onb_login_password')}
                  />
                  <Pressable
                    hitSlop={10}
                    style={styles.eyeBtn}
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword
                        ? t('login_a11y_hide_password')
                        : t('login_a11y_show_password')
                    }
                  >
                    <Feather
                      name={showPassword ? 'eye' : 'eye-off'}
                      size={18}
                      color={c.mutedForeground}
                    />
                  </Pressable>
                </View>
                {fieldError('password')}
              </View>

              <PressableScale
                style={[
                  styles.primaryBtn,
                  { backgroundColor: loading ? c.primaryDark : c.primary },
                ]}
                onPress={handleLogin}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel={t('onb_login_signin')}
                accessibilityState={{ disabled: loading, busy: loading }}
              >
                {loading ? (
                  <ActivityIndicator color={c.primaryForeground} size="small" />
                ) : (
                  <Text style={[styles.primaryBtnText, { color: c.primaryForeground }]}>
                    {t('onb_login_signin')}
                  </Text>
                )}
              </PressableScale>
            </View>
          </BlurView>
        </Animated.View>

        {/* Divider */}
        <Animated.View style={[styles.divider, enterStyle]}>
          <View style={[styles.divLine, { backgroundColor: c.border }]} />
          <Text style={[styles.divText, { color: c.mutedForeground }]}>{t('onb_choice_or')}</Text>
          <View style={[styles.divLine, { backgroundColor: c.border }]} />
        </Animated.View>

        {/* Social buttons — glass surface, real brand marks. */}
        <Animated.View style={[styles.socialCol, enterStyle]}>
          <PressableScale
            onPress={handleGoogleSignIn}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={t('onb_continue_google')}
            accessibilityState={{ disabled: loading }}
          >
            <View
              style={[
                styles.socialBtn,
                { backgroundColor: glass.social, borderColor: glass.border, shadowColor: c.shadow },
              ]}
            >
              <View style={styles.socialIconWrap}>
                <GoogleMark size={20} />
              </View>
              <Text style={[styles.socialBtnText, { color: c.text }]}>
                {t('onb_continue_google')}
              </Text>
            </View>
          </PressableScale>

          <PressableScale
            onPress={handleAppleSignIn}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={t('onb_continue_apple')}
            accessibilityState={{ disabled: loading }}
          >
            <View
              style={[
                styles.socialBtn,
                { backgroundColor: glass.social, borderColor: glass.border, shadowColor: c.shadow },
              ]}
            >
              <View style={styles.socialIconWrap}>
                <AppleMark size={22} color={isDark ? '#FFFFFF' : '#000000'} />
              </View>
              <Text style={[styles.socialBtnText, { color: c.text }]}>
                {t('onb_continue_apple')}
              </Text>
            </View>
          </PressableScale>
        </Animated.View>

        {/* Footer */}
        <Animated.View style={[styles.switchRow, enterStyle]}>
          <Text style={[styles.switchText, { color: c.mutedStrong }]}>
            {t('onb_login_no_account')}
          </Text>
          <PressableScale
            onPress={() => router.replace('/(auth)/signup' as any)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={t('onb_login_signup_link')}
          >
            <Text style={[styles.switchLink, { color: c.primary }]}>
              {t('onb_login_signup_link')}
            </Text>
          </PressableScale>
        </Animated.View>
      </KeyboardAwareScrollViewCompat>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 22 },
  blobLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  blob: { position: 'absolute', borderRadius: 999 },

  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 12,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 22,
  },
  headerText: { flex: 1, flexShrink: 1, paddingRight: 12 },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 23, lineHeight: 29, marginBottom: 6 },
  subtitle: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 18 },
  logoBox: { width: 84, alignItems: 'flex-end' },

  cardShadow: {
    borderRadius: 28,
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  card: { borderRadius: 28, borderWidth: 1, overflow: 'hidden' },
  topHighlight: { position: 'absolute', top: 0, left: 24, right: 24, height: 1 },
  cardContent: { padding: 18 },

  fieldWrap: { marginBottom: 16 },
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  label: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  forgotText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 52,
    borderWidth: 1,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 15, paddingVertical: 12, padding: 0 },
  eyeBtn: { padding: 2, marginLeft: 6 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  errorText: { fontFamily: 'Manrope_500Medium', fontSize: 12 },

  primaryBtn: {
    borderRadius: 26,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  primaryBtnText: { fontFamily: 'Manrope_600SemiBold', fontSize: 16 },

  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22, marginBottom: 16 },
  divLine: { flex: 1, height: 1 },
  divText: { fontFamily: 'Manrope_400Regular', fontSize: 12 },

  socialCol: { gap: 12, marginBottom: 24 },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 26,
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  socialIconWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  socialBtnText: { fontFamily: 'Manrope_500Medium', fontSize: 15 },

  switchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 'auto',
    paddingTop: 8,
  },
  switchText: { fontFamily: 'Manrope_400Regular', fontSize: 14 },
  switchLink: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
});
