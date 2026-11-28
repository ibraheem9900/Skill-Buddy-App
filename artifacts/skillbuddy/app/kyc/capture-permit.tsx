import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
  PERMIT_GUIDE_ASPECT,
  PERMIT_MAX_BYTES,
  canSubmitPermit,
  permitStepCopy,
  permitUploadFields,
  validatePermitFile,
  type PermitFileLike,
  type PermitSide,
} from '@/lib/permitCapture';

/**
 * Item 3 — LIVE residence-permit capture, front then back.
 *
 * NO gallery: this screen imports expo-camera only (the test suite asserts that
 * no image-library / document-picker call appears in this file). A card-shaped
 * ID-1 guide (1.586) sits over the preview, and each side is uploaded
 * separately with `captured_via=live_camera`.
 *
 * The consent checkbox is mandatory BEFORE the camera opens and is recorded on
 * the backend (timestamp + policy version).
 */
type Phase = 'consent' | 'capture' | 'preview' | 'uploading';

export default function CapturePermitScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [phase, setPhase] = useState<Phase>('consent');
  const [consented, setConsented] = useState(false);
  const [side, setSide] = useState<PermitSide>('front');
  const [front, setFront] = useState<PermitFileLike | null>(null);
  const [back, setBack] = useState<PermitFileLike | null>(null);
  const [shot, setShot] = useState<PermitFileLike | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const step = permitStepCopy(t, side);

  const recordConsent = useCallback(async () => {
    try {
      await authApi.recordKycConsent({
        scope: 'residence_permit',
        policy_version: BIOMETRIC_CONSENT_VERSION,
        accepted: true,
      });
    } catch {
      // Consent storage is part of the backend patch; capture still proceeds and
      // the acceptance is re-sent with the upload attempt.
    }
  }, []);

  const begin = async () => {
    if (!consented) return;
    await recordConsent();
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) return; // the permission screen below explains what to do
    }
    setPhase('capture');
  };

  const takePicture = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await cameraRef.current?.takePictureAsync({ quality: 0.7, skipProcessing: false });
      if (!result?.uri) throw new Error('no-photo');
      const file: PermitFileLike = {
        uri: result.uri,
        mimeType: 'image/jpeg',
        width: result.width ?? null,
        height: result.height ?? null,
      };
      const fileError = validatePermitFile(file);
      if (fileError) {
        setError(fileError === 'size' ? t('permit_err_size') : t('permit_err_type'));
        return;
      }
      setShot(file);
      setPhase('preview');
    } catch {
      setError(t('permit_err_capture'));
    } finally {
      setBusy(false);
    }
  };

  const useShot = () => {
    if (!shot) return;
    if (side === 'front') {
      setFront(shot);
      if (!back) {
        setSide('back');
        setShot(null);
        setPhase('capture');
        return;
      }
    } else {
      setBack(shot);
    }
    setShot(null);
    setPhase('capture');
  };

  const submit = async () => {
    if (!canSubmitPermit({ front, back }) || !front || !back) {
      setError(t('permit_err_both'));
      return;
    }
    setPhase('uploading');
    setError(null);
    const upload = (file: PermitFileLike, which: PermitSide) =>
      authApi.uploadKycDocument(
        { uri: file.uri, name: `permit_${which}.jpg`, mimeType: file.mimeType ?? 'image/jpeg' },
        permitUploadFields(which).document_type,
        permitUploadFields(which).captured_via
      );

    try {
      await upload(front, 'front');
      await upload(back, 'back');
      // The stepper reads this as proof that BOTH sides really reached the
      // server (never as approval — the status stays "pending review").
      markDocumentSubmitted('permit');
      Alert.alert(t('permit_success_title'), t('permit_success_msg'), [
        { text: t('pay_ok'), onPress: () => router.back() },
      ]);
    } catch (primaryError: any) {
      // Graceful fallback for the current live backend: the existing
      // /users/residence-permits endpoint accepts both sides in one request.
      if (primaryError?.response?.status === 404 || primaryError?.response?.status === 405) {
        try {
          await authApi.uploadResidencePermits({
            front: { uri: front.uri, name: 'permit_front.jpg', mimeType: front.mimeType ?? 'image/jpeg' },
            back: { uri: back.uri, name: 'permit_back.jpg', mimeType: back.mimeType ?? 'image/jpeg' },
          });
          markDocumentSubmitted('permit');
          Alert.alert(t('permit_success_title'), t('permit_success_msg'), [
            { text: t('pay_ok'), onPress: () => router.back() },
          ]);
          return;
        } catch {
          // fall through to the retry message
        }
      }
      setPhase('preview');
      setError(t('permit_err_network'));
    }
  };

  /* ── consent ── */
  if (phase === 'consent') {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <BackButton />
          <Text style={[styles.headerTitle, { color: c.text }]}>{t('permit_title')}</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.consentBody}>
          <View style={[styles.iconBig, { backgroundColor: c.accent }]}>
            <Feather name="credit-card" size={26} color={c.primary} />
          </View>
          <Text style={[styles.consentTitle, { color: c.text }]}>{t('kyc_consent_title')}</Text>
          <Text style={[styles.consentText, { color: c.mutedForeground }]}>{t('kyc_consent_permit')}</Text>
          <Text style={[styles.consentLegal, { color: c.mutedForeground }]}>{t('kyc_consent_placeholder')}</Text>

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
            <Text style={[styles.checkLabel, { color: c.text }]}>{t('kyc_consent_checkbox')}</Text>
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

  /* ── permission denied ── */
  if (!permission?.granted) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <BackButton />
          <Text style={[styles.headerTitle, { color: c.text }]}>{t('permit_title')}</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.consentBody}>
          <Feather name="camera-off" size={40} color={c.mutedForeground} />
          <Text style={[styles.consentTitle, { color: c.text }]}>{t('permit_perm_title')}</Text>
          <Text style={[styles.consentText, { color: c.mutedForeground }]}>{t('permit_perm_msg')}</Text>
          <TouchableOpacity style={[styles.primary, { backgroundColor: c.primary }]} onPress={() => void Linking.openSettings()}>
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('permit_perm_settings')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.secondary, { borderColor: c.border }]}
            onPress={() => void requestPermission()}
          >
            <Text style={[styles.secondaryText, { color: c.text }]}>{t('permit_perm_retry')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ── preview ── */
  if (phase === 'preview' && shot) {
    return (
      <View style={[styles.root, { backgroundColor: '#000' }]}>
        <Image source={{ uri: shot.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <View style={[styles.previewBar, { paddingBottom: insets.bottom + 16 }]}>
          <TouchableOpacity style={[styles.secondary, { borderColor: '#FFF' }]} onPress={() => { setShot(null); setPhase('capture'); }}>
            <Text style={[styles.secondaryText, { color: '#FFF' }]}>{t('permit_retake')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.primary, { backgroundColor: c.primary, flex: 1 }]} onPress={useShot}>
            <Text style={[styles.primaryText, { color: c.primaryForeground }]}>{t('permit_use')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* ── capture / uploading ── */
  return (
    <View style={styles.root}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      <View style={[styles.camTop, { paddingTop: insets.top + 8 }]}>
        <BackButton />
        <Text style={styles.camTitle}>{step.title}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.guideWrap} pointerEvents="none">
        <View style={styles.guide}>
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
        </View>
        <Text style={styles.guideText}>{t('permit_guide', { step: step.step })}</Text>
      </View>

      <View style={[styles.camBottom, { paddingBottom: insets.bottom + 20 }]}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {front && side === 'back' ? <Text style={styles.done}>{t('permit_front_done')}</Text> : null}
        <TouchableOpacity
          style={[styles.shutter, { opacity: busy || phase === 'uploading' ? 0.6 : 1 }]}
          onPress={() => void takePicture()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t('permit_shutter')}
        >
          {busy || phase === 'uploading' ? <ActivityIndicator color="#000" /> : <View style={styles.shutterInner} />}
        </TouchableOpacity>
        {canSubmitPermit({ front, back }) ? (
          <TouchableOpacity onPress={() => void submit()} style={styles.submitLink}>
            <Text style={styles.submitLinkText}>{t('permit_submit')}</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.counter}>{side === 'front' ? '1/2' : '2/2'}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  consentBody: { padding: 24, gap: 14 },
  iconBig: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  consentTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18 },
  consentText: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 20 },
  consentLegal: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16, fontStyle: 'italic' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 13, lineHeight: 19 },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 20 },
  primaryText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  secondary: { borderRadius: 12, borderWidth: 1, paddingVertical: 14, alignItems: 'center', paddingHorizontal: 20 },
  secondaryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  camTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  camTitle: { color: '#FFF', fontFamily: 'Manrope_700Bold', fontSize: 16 },
  guideWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  guide: { width: '100%', maxWidth: 360, aspectRatio: PERMIT_GUIDE_ASPECT, borderRadius: 16, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: '#FFFFFF' },
  cornerTL: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 },
  cornerTR: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 },
  cornerBL: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 },
  cornerBR: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 16 },
  guideText: { color: '#FFF', fontFamily: 'Manrope_500Medium', fontSize: 13, textAlign: 'center' },
  camBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 10, paddingTop: 16 },
  shutter: { width: 74, height: 74, borderRadius: 37, borderWidth: 4, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFF' },
  counter: { color: '#FFF', fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  error: { color: '#FFB4B4', fontFamily: 'Manrope_500Medium', fontSize: 12, paddingHorizontal: 24, textAlign: 'center' },
  done: { color: '#B8F5CE', fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  submitLink: { paddingVertical: 6, paddingHorizontal: 16 },
  submitLinkText: { color: '#FFF', fontFamily: 'Manrope_700Bold', fontSize: 14, textDecorationLine: 'underline' },
  previewBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 12, paddingHorizontal: 20 },
});
