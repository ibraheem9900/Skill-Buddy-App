import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { authApi } from '@/services/api';
import BackButton from '@/components/BackButton';
import { BIOMETRIC_CONSENT_VERSION } from '@/config/legal';
import { markDocumentSubmitted } from '@/lib/kycProgress';
import {
  FACE_COUNTDOWN_SECONDS,
  FACE_RECORDING_MS,
  canStartCapture,
  countdownLabel,
  shouldStopRecording,
} from '@/lib/faceCapture';

/**
 * Item 4 — face video capture ONLY (no liveness matching; that is Phase 5).
 *
 * Consent first → front camera with an oval guide → 3-2-1 countdown → recording
 * that STOPS ITSELF at 3 seconds (recordAsync maxDuration plus a local timer as
 * the second guard) → preview with Retake / Submit → upload.
 */
type Phase = 'consent' | 'ready' | 'countdown' | 'recording' | 'preview' | 'uploading';

export default function CaptureFaceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [phase, setPhase] = useState<Phase>('consent');
  const [consented, setConsented] = useState(false);
  const [count, setCount] = useState<string | null>(null);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const arrow = useRef(new Animated.Value(0)).current;

  const clearTimers = useCallback(() => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(arrow, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(arrow, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [arrow, phase]);

  const begin = async () => {
    if (!consented) return;
    try {
      await authApi.recordKycConsent({
        scope: 'face_video',
        policy_version: BIOMETRIC_CONSENT_VERSION,
        accepted: true,
      });
    } catch {
      // Consent storage ships with the backend patch; capture still proceeds.
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) return;
    }
    setPhase('ready');
  };

  const startRecording = useCallback(async () => {
    if (phase !== 'ready' || recording || !permission?.granted) return;
    setError(null);
    setPhase('countdown');
    setCount(String(FACE_COUNTDOWN_SECONDS));

    let elapsed = 0;
    const tick = setInterval(() => {
      elapsed += 1000;
      setCount(countdownLabel(elapsed) ?? null);
    }, 1000);
    timers.current.push(tick as unknown as ReturnType<typeof setTimeout>);

    const startTimer = setTimeout(async () => {
      clearInterval(tick);
      setCount(null);
      setPhase('recording');
      setRecording(true);
      // The local timer is the authoritative stop so the clip is never longer
      // than 3 s, even if the native maxDuration fires late.
      const stop = setTimeout(() => {
        cameraRef.current?.stopRecording();
      }, FACE_RECORDING_MS);
      timers.current.push(stop);
      try {
        const result = await cameraRef.current?.recordAsync({ maxDuration: 3 });
        if (result?.uri) {
          setVideoUri(result.uri);
          setPhase('preview');
        } else {
          setPhase('ready');
          setError(t('face_err_capture'));
        }
      } catch {
        setPhase('ready');
        setError(t('face_err_capture'));
      } finally {
        setRecording(false);
        clearTimers();
      }
    }, FACE_COUNTDOWN_SECONDS * 1000);
    timers.current.push(startTimer);
  }, [clearTimers, permission?.granted, phase, recording, t]);

  const submit = async () => {
    if (!videoUri) return;
    setPhase('uploading');
    setError(null);
    try {
      await authApi.uploadFaceVideo({ uri: videoUri, name: 'face_auth.mp4', mimeType: 'video/mp4' });
      // Proven upload → the pilot stepper may advance (never "approved").
      markDocumentSubmitted('face');
      Alert.alert(t('face_success_title'), t('face_success_msg'), [
        { text: t('pay_ok'), onPress: () => router.back() },
      ]);
    } catch (err: any) {
      setPhase('preview');
      setError(
        err?.response?.status === 404
          ? t('face_err_unavailable')
          : err?.response
            ? t('face_err_generic')
            : t('face_err_network')
      );
    }
  };

  if (phase === 'consent') {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <BackButton />
          <Text style={[styles.headerTitle, { color: c.text }]}>{t('face_title')}</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.body}>
          <View style={[styles.iconBig, { backgroundColor: c.accent }]}>
            <Feather name="video" size={26} color={c.primary} />
          </View>
          <Text style={[styles.title, { color: c.text }]}>{t('kyc_consent_title')}</Text>
          <Text style={[styles.text, { color: c.mutedForeground }]}>{t('kyc_consent_face')}</Text>
          <Text style={[styles.legal, { color: c.mutedForeground }]}>{t('kyc_consent_biometric')}</Text>
          <Pressable
            style={styles.checkRow}
            onPress={() => setConsented((value) => !value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consented }}
          >
            <View
              style={[
                styles.checkbox,
                { borderColor: consented ? c.primary : c.border, backgroundColor: consented ? c.primary : 'transparent' },
              ]}
            >
              {consented ? <Feather name="check" size={14} color={c.primaryForeground} /> : null}
            </View>
            <Text style={[styles.checkLabel, { color: c.text }]}>{t('kyc_consent_checkbox_face')}</Text>
          </Pressable>
          <TouchableOpacity
            style={[styles.primary, { backgroundColor: consented ? c.primary : c.muted }]}
            onPress={() => void begin()}
            disabled={!consented}
          >
            <Text style={[styles.primaryText, { color: consented ? c.primaryForeground : c.mutedForeground }]}>
              {t('kyc_consent_continue')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!permission?.granted) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <BackButton />
          <Text style={[styles.headerTitle, { color: c.text }]}>{t('face_title')}</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.body}>
          <Feather name="camera-off" size={40} color={c.mutedForeground} />
          <Text style={[styles.title, { color: c.text }]}>{t('permit_perm_title')}</Text>
          <Text style={[styles.text, { color: c.mutedForeground }]}>{t('permit_perm_msg')}</Text>
          <TouchableOpacity style={[styles.primary, { backgroundColor: c.primary }]} onPress={() => void Linking.openSettings()}>
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('permit_perm_settings')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.camRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="front" mute mode="video" />
      <View style={[styles.camTop, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={styles.camTitle}>{t('face_title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.ovalWrap} pointerEvents="none">
        <View style={styles.oval} />
        {phase === 'recording' ? (
          <Animated.View
            style={[
              styles.arrow,
              { transform: [{ translateX: arrow.interpolate({ inputRange: [0, 1], outputRange: [40, -40] }) }] },
            ]}
          >
            <Feather name="arrow-left" size={26} color="#FFF" />
          </Animated.View>
        ) : null}
        <Text style={styles.instruction}>{t('face_instruction')}</Text>
      </View>

      {phase === 'countdown' && count ? (
        <View style={styles.countWrap} pointerEvents="none">
          <Text style={styles.count}>{count}</Text>
        </View>
      ) : null}

      <View style={[styles.camBottom, { paddingBottom: insets.bottom + 20 }]}>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {phase === 'preview' ? (
          <View style={styles.previewRow}>
            <TouchableOpacity
              style={[styles.secondary, { borderColor: '#FFF' }]}
              onPress={() => { setVideoUri(null); setPhase('ready'); }}
            >
              <Text style={[styles.secondaryText, { color: '#FFF' }]}>{t('permit_retake')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primary, { backgroundColor: c.primary }]} onPress={() => void submit()}>
              <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('face_submit')}</Text>
            </TouchableOpacity>
          </View>
        ) : phase === 'uploading' ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <>
            <Text style={styles.hint}>{phase === 'recording' ? t('face_recording') : t('face_ready')}</Text>
            <TouchableOpacity
              style={[styles.shutter, { opacity: phase === 'ready' ? 1 : 0.5 }]}
              onPress={() => void startRecording()}
              disabled={phase !== 'ready'}
              accessibilityRole="button"
              accessibilityLabel={t('face_record')}
            >
              <View style={styles.shutterInner} />
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  camRoot: { flex: 1, backgroundColor: '#000' },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  body: { padding: 24, gap: 14 },
  iconBig: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  text: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 20 },
  legal: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, fontStyle: 'italic' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 13, lineHeight: 19 },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 24 },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  secondary: { borderRadius: 12, borderWidth: 1, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 20 },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  camTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  camTitle: { color: '#FFF', fontFamily: 'Manrope_700Bold', fontSize: 16 },
  ovalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  oval: { width: 230, height: 310, borderRadius: 115, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' },
  arrow: { position: 'absolute', top: '46%' },
  instruction: { color: '#FFF', fontFamily: 'Manrope_600SemiBold', fontSize: 15, textAlign: 'center', paddingHorizontal: 32 },
  countWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  count: { color: '#FFF', fontFamily: 'Manrope_700Bold', fontSize: 96, opacity: 0.92 },
  camBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 10, paddingTop: 16 },
  hint: { color: '#FFF', fontFamily: 'Manrope_500Medium', fontSize: 12 },
  shutter: { width: 74, height: 74, borderRadius: 37, borderWidth: 4, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFF' },
  previewRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, alignSelf: 'stretch' },
  error: { color: '#FFB4B4', fontFamily: 'Manrope_500Medium', fontSize: 12, paddingHorizontal: 24, textAlign: 'center' },
});
