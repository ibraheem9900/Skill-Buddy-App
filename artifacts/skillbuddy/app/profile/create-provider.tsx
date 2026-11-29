import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { authApi } from '@/services/api';
import BackButton from '@/components/BackButton';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import ServicePickerSheet from '@/components/ServicePickerSheet';
import useKycStatus from '@/hooks/useKycStatus';
import useProviderSkills from '@/hooks/useProviderSkills';
import { markNearbyStale } from '@/lib/nearbyStale';
import { wasDocumentSubmitted } from '@/lib/kycProgress';
import {
  PILOT_APPLICATION_STEPS,
  canLeaveStep,
  nextStep,
  previousStep,
  stepIndex,
  type PilotStep,
} from '@/lib/joinPilot';
import {
  choosePrimary,
  chooseSecondary,
  isServiceChosen,
  planSkillWrites,
  skillChoiceErrorKey,
  skillChoiceFrom,
  skillsToDemote,
  type SkillChoice,
} from '@/lib/skillSelection';
import {
  SERVICE_RADIUS_DEFAULT,
  SERVICE_RADIUS_MAX,
  SERVICE_RADIUS_MIN,
} from '@/lib/nearbyJobs';
import type { ProviderSkill, ServiceListItem } from '@/types';
import { formatEuroAmount } from '@/lib/pricePoints';

/**
 * "Become a Pilot" — the pilot application STEPPER (Part 1 item 7, Part 2 item 6).
 *
 * SIX STEPS, in the order lib/joinPilot defines (and its tests assert):
 *   1 personal      the profile fields this screen always collected
 *   2 skills        Primary (required) + Secondary (optional) from the live
 *                   catalogue — written as REAL skill rows with skill_type
 *   3 certification optional, via the existing certifications screen
 *   4 permit        the live camera capture (/kyc/capture-permit)
 *   5 face          the 3-second face video (/kyc/capture-face)
 *   6 review        summary + consent + submit
 *
 * THE PROFILE IS STILL ONE REQUEST: POST /providers/profile with exactly the
 * body it always sent (bio ≤500, hourly_rate as a NUMBER, provider_type,
 * service_radius 1–30). Nothing about that call changed; the steps above it only
 * collect what the same submission then writes.
 *
 * WHAT "SUBMITTED" MEANS: the permit and face steps advance only when there is
 * real evidence — the upload returned success in this session (lib/kycProgress,
 * set by the capture screens) or the verification-status endpoint reports the
 * document. A 404 on that endpoint never blocks the step; nothing is invented.
 *
 * SKILLS ARE WRITTEN AFTER THE PROFILE EXISTS: POST /providers/me/skills
 * {service_id} returns the row, then PATCH {skill_type} sets PRIMARY/SECONDARY,
 * and any other PRIMARY row is demoted so exactly one primary remains. If the
 * skills calls fail the profile is still created — the screen says so and sends
 * the pilot to Professional Info rather than pretending the skills were saved.
 *
 * Every failure keeps the user on the step with the backend's own message.
 */
const PROVIDER_TYPES = ['INDIVIDUAL', 'COMPANY', 'AGENCY'] as const;
const BIO_MAX = 500;
const RADIUS_MIN = SERVICE_RADIUS_MIN;
const RADIUS_MAX = SERVICE_RADIUS_MAX;

const FIELD_TO_STATE: Record<string, string> = {
  bio: 'bio',
  hourly_rate: 'rate',
  provider_type: 'providerType',
  service_radius: 'radius',
};

const STEP_LABEL_KEY: Record<PilotStep, any> = {
  personal: 'cp_step_personal',
  skills: 'cp_step_skills',
  certification: 'cp_step_certification',
  permit: 'cp_step_permit',
  face: 'cp_step_face',
  review: 'cp_step_review',
};

export default function CreateProviderProfileScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [step, setStep] = useState<PilotStep>('personal');

  /* ── step 1: personal ─────────────────────────────────────────────────── */
  const [bio, setBio] = useState('');
  const [rate, setRate] = useState('');
  const [providerType, setProviderType] = useState<string>('INDIVIDUAL');
  const [radius, setRadius] = useState(SERVICE_RADIUS_DEFAULT);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  /* ── step 2: skills ───────────────────────────────────────────────────── */
  const skillsState = useProviderSkills();
  const [choice, setChoice] = useState<SkillChoice>({ primaryServiceId: null, secondaryServiceId: null });
  const [primaryTitle, setPrimaryTitle] = useState<string | null>(null);
  const [secondaryTitle, setSecondaryTitle] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<'primary' | 'secondary' | null>(null);

  /* ── steps 4/5: documents ─────────────────────────────────────────────── */
  const kyc = useKycStatus('PROVIDER', true);
  const [sessionPermit, setSessionPermit] = useState(wasDocumentSubmitted('permit'));
  const [sessionFace, setSessionFace] = useState(wasDocumentSubmitted('face'));

  /* ── step 6: review ───────────────────────────────────────────────────── */
  const [consented, setConsented] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const permitSubmitted = useMemo(() => {
    const served = kyc.documents.some(
      (doc) =>
        (doc.type === 'residence_permit_front' || doc.type === 'residence_permit_back') &&
        (doc.status === 'pending' || doc.status === 'approved')
    );
    return served || sessionPermit;
  }, [kyc.documents, sessionPermit]);

  const faceSubmitted = useMemo(() => {
    const served = kyc.documents.some(
      (doc) => doc.type === 'face_video' && (doc.status === 'pending' || doc.status === 'approved')
    );
    return served || sessionFace;
  }, [kyc.documents, sessionFace]);

  // The server's own skill rows prefill the pair once the pilot has any.
  const prefillDone = React.useRef(false);
  React.useEffect(() => {
    if (prefillDone.current) return;
    if (skillsState.status !== 'ready' || !skillsState.skills) return;
    prefillDone.current = true;
    const fromServer = skillChoiceFrom(skillsState.skills);
    if (fromServer.primaryServiceId === null) return;
    setChoice(fromServer);
    const primary = skillsState.skills.find((row) => row.service_id === fromServer.primaryServiceId);
    const secondary = skillsState.skills.find((row) => row.service_id === fromServer.secondaryServiceId);
    setPrimaryTitle(primary?.service_title ?? null);
    setSecondaryTitle(secondary?.service_title ?? null);
  }, [skillsState.status, skillsState.skills]);

  // Coming back from a capture screen: re-read the server state AND the session
  // evidence, so the step updates the moment the upload succeeded.
  useFocusEffect(
    useCallback(() => {
      setSessionPermit(wasDocumentSubmitted('permit'));
      setSessionFace(wasDocumentSubmitted('face'));
      if (kyc.fromServer) kyc.refresh();
      void skillsState.load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [kyc.fromServer])
  );

  /* ── validation ───────────────────────────────────────────────────────── */

  const validatePersonal = (): boolean => {
    const errors: Record<string, string> = {};
    const trimmedBio = bio.trim();
    if (!trimmedBio) errors.bio = t('cp_err_bio_required');
    else if (trimmedBio.length > BIO_MAX) errors.bio = t('cp_err_bio_max');
    const rateNum = Number(rate.replace(',', '.'));
    if (!rate.trim()) errors.rate = t('cp_err_rate_required');
    else if (!Number.isFinite(rateNum) || rateNum < 0) errors.rate = t('cp_err_rate_invalid');
    if (!providerType) errors.providerType = t('cp_err_type_required');
    if (!Number.isInteger(radius) || radius < RADIUS_MIN || radius > RADIUS_MAX) errors.radius = t('cp_err_radius');
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const personalComplete = bio.trim().length > 0 && rate.trim().length > 0;

  const canContinue = canLeaveStep(step, {
    personalComplete,
    primarySkillId: choice.primaryServiceId,
    permitSubmitted,
    faceSubmitted,
  });

  const goNext = () => {
    setGeneralError(null);
    if (step === 'personal' && !validatePersonal()) return;
    const next = nextStep(step);
    if (next) setStep(next);
  };

  const goBack = () => {
    const previous = previousStep(step);
    if (previous) setStep(previous);
    else router.back();
  };

  /* ── skills: write after the profile exists ───────────────────────────── */

  /**
   * Write the pair through the live endpoints. Returns true when every write
   * landed. `existing` is passed in so the caller controls which snapshot the
   * plan was built from.
   */
  const saveSkills = async (existing: ProviderSkill[]): Promise<boolean> => {
    const writes = planSkillWrites(choice, existing);
    try {
      for (const write of writes) {
        let skillId = write.existingSkillId;
        if (skillId === null) {
          const created = await authApi.createProviderSkill({ service_id: write.serviceId });
          skillId = created.data.id;
        }
        await authApi.updateProviderSkill(skillId, { skill_type: write.skillType, is_active: true });
      }
      for (const demote of skillsToDemote(choice, existing)) {
        await authApi.updateProviderSkill(demote.skillId, { skill_type: 'SECONDARY' });
      }
      markNearbyStale();
      return true;
    } catch {
      return false;
    }
  };

  /* ── submit ───────────────────────────────────────────────────────────── */

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!consented) {
      setSubmitError(t('cp_review_consent_required'));
      return;
    }
    if (!validatePersonal()) {
      setStep('personal');
      return;
    }
    setSubmitting(true);
    let profileReady = false;
    try {
      // UNCHANGED body — the same POST this screen has always sent.
      await authApi.createProviderProfile({
        bio: bio.trim(),
        hourly_rate: Number(rate.replace(',', '.')),
        provider_type: providerType,
        service_radius: radius,
      });
      profileReady = true;
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      // A profile that already exists is not a failure for this flow: the pilot
      // may be here to add the skills they never picked.
      if (status === 400 || status === 409) {
        profileReady = true;
      } else if (Array.isArray(detail) && detail.length) {
        const mapped: Record<string, string> = {};
        const general: string[] = [];
        for (const d of detail) {
          const apiField = Array.isArray(d?.loc) ? String(d.loc[d.loc.length - 1]) : null;
          let msg = typeof d?.msg === 'string' ? d.msg : 'Invalid value.';
          if (msg.startsWith('Value error, ')) msg = msg.slice('Value error, '.length);
          const stateKey = apiField ? FIELD_TO_STATE[apiField] : undefined;
          if (stateKey) mapped[stateKey] = msg.charAt(0).toUpperCase() + msg.slice(1);
          else general.push(msg);
        }
        setFieldErrors(mapped);
        if (general.length) setSubmitError(general.join('\n'));
        setStep('personal');
      } else if (err?.response) {
        setSubmitError(t('cp_err_generic'));
      } else {
        setSubmitError(t('cp_err_network'));
      }
    }

    if (!profileReady) {
      setSubmitting(false);
      return;
    }

    // The profile exists: now the skills. A failure here is reported, not hidden
    // — the profile itself is already created.
    let skillsOk = true;
    if (choice.primaryServiceId !== null) {
      skillsOk = await saveSkills(skillsState.skills ?? []);
      if (skillsOk) await skillsState.load(true);
    }

    setSubmitting(false);
    if (!skillsOk) {
      Alert.alert(t('cprov_success_title'), t('cp_created_skills_failed'), [
        { text: t('pay_ok'), onPress: () => router.replace('/profile/professional' as any) },
      ]);
      return;
    }
    Alert.alert(t('cprov_success_title'), t('cprov_success_msg'), [
      { text: t('pay_ok'), onPress: () => router.replace('/profile/professional' as any) },
    ]);
  };

  /* ── picker ───────────────────────────────────────────────────────────── */

  const onPickService = (service: ServiceListItem) => {
    if (pickerFor === 'primary') {
      setChoice((current) => choosePrimary(current, service.id));
      setPrimaryTitle(service.title);
      if (choice.secondaryServiceId === service.id) setSecondaryTitle(null);
    } else if (pickerFor === 'secondary') {
      setChoice((current) => chooseSecondary(current, service.id));
      setSecondaryTitle(service.title);
    }
    setPickerFor(null);
  };

  /* ── shared bits ──────────────────────────────────────────────────────── */

  const renderField = (
    label: string,
    value: string,
    set: (v: string) => void,
    errorKey: string,
    opts: { icon: 'file-text' | 'tag'; multiline?: boolean; keyboardType?: 'default' | 'decimal-pad' } = { icon: 'file-text' },
  ) => (
    <View>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <View style={[styles.inputRow, { backgroundColor: c.muted, borderColor: fieldErrors[errorKey] ? c.destructive : c.border }]}>
        <Feather name={opts.icon} size={18} color={c.mutedForeground} style={{ marginRight: 10 }} />
        <TextInput
          style={[styles.input, { color: c.text }]}
          value={value}
          onChangeText={(v) => {
            set(v);
            if (fieldErrors[errorKey]) setFieldErrors((prev) => { const n = { ...prev }; delete n[errorKey]; return n; });
          }}
          placeholder={label}
          placeholderTextColor={c.mutedForeground}
          multiline={opts.multiline}
          numberOfLines={opts.multiline ? 4 : undefined}
          keyboardType={opts.keyboardType}
          autoCapitalize={opts.multiline ? 'sentences' : 'none'}
        />
      </View>
      {fieldErrors[errorKey] ? <Text style={[styles.errText, { color: c.destructive }]}>{fieldErrors[errorKey]}</Text> : null}
    </View>
  );

  const stepCard = (
    icon: React.ComponentProps<typeof Feather>['name'],
    title: string,
    body: string,
    done: boolean,
    cta: string,
    onPress: () => void,
  ) => (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: done ? c.success : c.border }]}>
      <View style={styles.cardHead}>
        <View style={[styles.cardIcon, { backgroundColor: done ? c.successLight : c.accent }]}>
          <Feather name={done ? 'check' : icon} size={18} color={done ? c.success : c.primary} />
        </View>
        <Text style={[styles.cardTitle, { color: c.text }]}>{title}</Text>
        {done ? (
          <View style={[styles.pill, { borderColor: c.success, backgroundColor: c.successLight }]}>
            <Text style={[styles.pillText, { color: c.success }]}>{t('cp_doc_pending')}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.cardBody, { color: c.mutedForeground }]}>{body}</Text>
      <TouchableOpacity
        style={[styles.cardCta, { borderColor: c.primary }]}
        onPress={onPress}
        accessibilityRole="button"
      >
        <Text style={[styles.cardCtaText, { color: c.primary }]}>{done ? t('cp_doc_again') : cta}</Text>
        <Feather name="arrow-right" size={14} color={c.primary} />
      </TouchableOpacity>
    </View>
  );

  const renderStep = () => {
    if (step === 'personal') {
      return (
        <>
          <Text style={[styles.intro, { color: c.mutedForeground }]}>{t('cp_intro')}</Text>

          {renderField(t('cp_bio'), bio, setBio, 'bio', { icon: 'file-text', multiline: true })}
          <Text style={[styles.charCount, { color: c.mutedForeground }]}>{bio.trim().length}/{BIO_MAX}</Text>

          {renderField(t('cp_rate'), rate, setRate, 'rate', { icon: 'tag', keyboardType: 'decimal-pad' })}

          <View>
            <Text style={[styles.label, { color: c.text }]}>{t('cp_provider_type')}</Text>
            <View style={styles.typeRow}>
              {PROVIDER_TYPES.map((pt) => (
                <Pressable
                  key={pt}
                  onPress={() => { setProviderType(pt); if (fieldErrors.providerType) setFieldErrors((p) => { const n = { ...p }; delete n.providerType; return n; }); }}
                  style={[
                    styles.typeChip,
                    { borderColor: providerType === pt ? c.primary : c.border, backgroundColor: providerType === pt ? c.primaryLight : c.card },
                  ]}
                >
                  <Text style={[styles.typeText, { color: providerType === pt ? c.primary : c.mutedForeground }]}>{pt}</Text>
                </Pressable>
              ))}
            </View>
            {fieldErrors.providerType ? <Text style={[styles.errText, { color: c.destructive }]}>{fieldErrors.providerType}</Text> : null}
          </View>

          <View>
            <Text style={[styles.label, { color: c.text }]}>{t('cp_radius', { n: radius })}</Text>
            <View style={styles.stepperRow}>
              <TouchableOpacity
                style={[styles.stepperBtn, { borderColor: c.border }]}
                onPress={() => setRadius((r) => Math.max(RADIUS_MIN, r - 1))}
                accessibilityLabel="-"
              >
                <Feather name="minus" size={16} color={c.text} />
              </TouchableOpacity>
              <Text style={[styles.stepperValue, { color: c.text }]}>{radius} km</Text>
              <TouchableOpacity
                style={[styles.stepperBtn, { borderColor: c.border }]}
                onPress={() => setRadius((r) => Math.min(RADIUS_MAX, r + 1))}
                accessibilityLabel="+"
              >
                <Feather name="plus" size={16} color={c.text} />
              </TouchableOpacity>
            </View>
            {fieldErrors.radius ? <Text style={[styles.errText, { color: c.destructive }]}>{fieldErrors.radius}</Text> : null}
          </View>
        </>
      );
    }

    if (step === 'skills') {
      const errorKey = skillChoiceErrorKey(choice);
      return (
        <>
          <Text style={[styles.intro, { color: c.mutedForeground }]}>{t('cp_skills_intro')}</Text>

          {(['primary', 'secondary'] as const).map((kind) => {
            const serviceId = kind === 'primary' ? choice.primaryServiceId : choice.secondaryServiceId;
            const title = kind === 'primary' ? primaryTitle : secondaryTitle;
            return (
              <View key={kind} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.cardHead}>
                  <Text style={[styles.label, { color: c.text, marginBottom: 0, flex: 1 }]}>
                    {kind === 'primary' ? t('cp_skill_primary') : t('cp_skill_secondary')}
                  </Text>
                  <Text style={[styles.hint, { color: c.mutedForeground }]}>
                    {kind === 'primary' ? t('cp_skill_required') : t('cp_skill_optional')}
                  </Text>
                </View>
                <Text style={[styles.serviceValue, { color: serviceId === null ? c.mutedForeground : c.text }]} numberOfLines={2}>
                  {serviceId === null
                    ? t('cp_skill_none')
                    : title ?? t('cp_skill_service', { id: serviceId })}
                </Text>
                <View style={styles.rowActions}>
                  <TouchableOpacity
                    style={[styles.cardCta, { borderColor: c.primary }]}
                    onPress={() => setPickerFor(kind)}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.cardCtaText, { color: c.primary }]}>
                      {serviceId === null ? t('cp_skill_pick') : t('cp_skill_change')}
                    </Text>
                  </TouchableOpacity>
                  {serviceId !== null ? (
                    <TouchableOpacity
                      onPress={() => {
                        if (kind === 'primary') {
                          setChoice((current) => choosePrimary(current, null));
                          setPrimaryTitle(null);
                        } else {
                          setChoice((current) => chooseSecondary(current, null));
                          setSecondaryTitle(null);
                        }
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.removeText, { color: c.destructive }]}>{t('cp_skill_remove')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })}

          {errorKey ? (
            <Text style={[styles.errText, { color: c.destructive }]}>{t(errorKey)}</Text>
          ) : null}

          <Text style={[styles.note, { color: c.mutedForeground }]}>
            {t('cp_skills_note')}
          </Text>
        </>
      );
    }

    if (step === 'certification') {
      return stepCard(
        'award',
        t('cp_cert_title'),
        t('cp_cert_body'),
        false,
        t('cp_cert_open'),
        () => router.push('/profile/certifications' as any),
      );
    }

    if (step === 'permit') {
      return stepCard(
        'credit-card',
        t('cp_permit_title'),
        t('cp_permit_body'),
        permitSubmitted,
        t('cp_permit_open'),
        () => router.push('/kyc/capture-permit' as any),
      );
    }

    if (step === 'face') {
      return stepCard(
        'video',
        t('cp_face_title'),
        t('cp_face_body'),
        faceSubmitted,
        t('cp_face_open'),
        () => router.push('/kyc/capture-face' as any),
      );
    }

    return (
      <>
        <Text style={[styles.intro, { color: c.mutedForeground }]}>{t('cp_review_body')}</Text>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.reviewLabel, { color: c.mutedForeground }]}>{t('cp_step_personal')}</Text>
          <Text style={[styles.reviewValue, { color: c.text }]}>
            {providerType} · {formatEuroAmount(rate)} {t('cp_review_per_hour')} · {radius} km
          </Text>
          <Text style={[styles.reviewSub, { color: c.mutedForeground }]} numberOfLines={3}>{bio.trim()}</Text>

          <View style={[styles.divider, { backgroundColor: c.border }]} />

          <Text style={[styles.reviewLabel, { color: c.mutedForeground }]}>{t('cp_step_skills')}</Text>
          <Text style={[styles.reviewValue, { color: c.text }]}>
            {primaryTitle ?? (choice.primaryServiceId !== null ? t('cp_skill_service', { id: choice.primaryServiceId }) : t('cp_review_none'))}
            {choice.secondaryServiceId !== null
              ? ` · ${secondaryTitle ?? t('cp_skill_service', { id: choice.secondaryServiceId })}`
              : ''}
          </Text>

          <View style={[styles.divider, { backgroundColor: c.border }]} />

          <Text style={[styles.reviewLabel, { color: c.mutedForeground }]}>{t('cp_step_permit')} / {t('cp_step_face')}</Text>
          <Text style={[styles.reviewValue, { color: c.text }]}>
            {permitSubmitted ? t('cp_doc_submitted') : t('cp_doc_missing')} ·{' '}
            {faceSubmitted ? t('cp_doc_submitted') : t('cp_doc_missing')}
          </Text>
          <Text style={[styles.reviewSub, { color: c.mutedForeground }]}>{t('cp_review_docs_note')}</Text>
        </View>

        <Pressable
          style={styles.consentRow}
          onPress={() => setConsented((value) => !value)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consented }}
        >
          <View style={[styles.checkbox, { borderColor: consented ? c.primary : c.border, backgroundColor: consented ? c.primary : 'transparent' }]}>
            {consented ? <Feather name="check" size={13} color={c.primaryForeground} /> : null}
          </View>
          <Text style={[styles.consentText, { color: c.text }]}>{t('cp_review_consent')}</Text>
        </Pressable>

        <TouchableOpacity onPress={() => router.push('/profile/legal?doc=terms' as any)} accessibilityRole="button">
          <Text style={[styles.legalLink, { color: c.primary }]}>{t('cp_review_terms')}</Text>
        </TouchableOpacity>

        {submitError ? (
          <View style={[styles.errorBanner, { backgroundColor: c.destructive + '18', borderColor: c.destructive }]}>
            <Feather name="alert-circle" size={16} color={c.destructive} />
            <Text style={[styles.errorBannerText, { color: c.destructive }]}>{submitError}</Text>
          </View>
        ) : null}
      </>
    );
  };

  const index = stepIndex(step);
  const isLast = step === 'review';

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <BackButton onPress={goBack} />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {t('cp_title')}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={[styles.progressWrap, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <View style={styles.progressTrack}>
          {PILOT_APPLICATION_STEPS.map((key, i) => (
            <View
              key={key}
              style={[
                styles.progressSegment,
                { backgroundColor: i <= index ? c.primary : c.muted },
              ]}
            />
          ))}
        </View>
        <View style={styles.progressRow}>
          <Text style={[styles.progressLabel, { color: c.text }]}>{t(STEP_LABEL_KEY[step])}</Text>
          <Text style={[styles.progressLabel, { color: c.mutedForeground }]}>
            {t('cp_step_of', { n: index + 1, total: PILOT_APPLICATION_STEPS.length })}
          </Text>
        </View>
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        bottomOffset={110}
      >
        {renderStep()}

        {generalError ? (
          <Text style={[styles.errText, { color: c.destructive }]}>{generalError}</Text>
        ) : null}
      </KeyboardAwareScrollViewCompat>

      <View
        style={[
          styles.bar,
          { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: Math.max(insets.bottom, 14) },
        ]}
      >
        {isLast ? (
          <TouchableOpacity
            style={[styles.submitBtn, { backgroundColor: c.primary, opacity: submitting || !consented ? 0.6 : 1 }]}
            onPress={() => void handleSubmit()}
            disabled={submitting || !consented}
            accessibilityRole="button"
            accessibilityState={{ disabled: submitting || !consented, busy: submitting }}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={c.primaryForeground} />
            ) : (
              <Text style={[styles.submitText, { color: c.primaryForeground }]}>{t('cp_submit')}</Text>
            )}
          </TouchableOpacity>
        ) : (
          <View style={styles.barRow}>
            <TouchableOpacity style={[styles.barBack, { borderColor: c.border }]} onPress={goBack} accessibilityRole="button">
              <Text style={[styles.barBackText, { color: c.text }]}>{t('cp_back')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.barNext, { backgroundColor: canContinue ? c.primary : c.muted }]}
              onPress={goNext}
              disabled={!canContinue}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canContinue }}
            >
              <Text style={[styles.barNextText, { color: canContinue ? c.primaryForeground : c.mutedForeground }]}>
                {t('cp_next')}
              </Text>
              <Feather name="arrow-right" size={16} color={canContinue ? c.primaryForeground : c.mutedForeground} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      <ServicePickerSheet
        visible={pickerFor !== null}
        onClose={() => setPickerFor(null)}
        selectedId={pickerFor === 'primary' ? choice.primaryServiceId : choice.secondaryServiceId}
        onSelect={onPickService}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 18, flex: 1, textAlign: 'center' },
  progressWrap: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, gap: 8 },
  progressTrack: { flexDirection: 'row', gap: 6 },
  progressSegment: { flex: 1, height: 4, borderRadius: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  scroll: { padding: 20, gap: 16, paddingBottom: 40 },
  intro: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  label: { fontFamily: 'Manrope_500Medium', fontSize: 13, marginBottom: 8 },
  hint: { fontFamily: 'Manrope_400Regular', fontSize: 11 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, borderWidth: 1 },
  input: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 14, minHeight: 40, textAlignVertical: 'top' },
  charCount: { fontFamily: 'Manrope_400Regular', fontSize: 11, marginTop: -8, alignSelf: 'flex-end' },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeChip: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  typeText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  errText: { fontFamily: 'Manrope_500Medium', fontSize: 12, marginTop: 4 },
  note: { fontFamily: 'Manrope_400Regular', fontSize: 11, lineHeight: 16 },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12 },
  errorBannerText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 13 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  stepperBtn: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepperValue: { fontFamily: 'Manrope_700Bold', fontSize: 16, minWidth: 70, textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: 'Manrope_700Bold', fontSize: 14, flex: 1 },
  cardBody: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18 },
  cardCta: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, alignSelf: 'flex-start' },
  cardCtaText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  pill: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontFamily: 'Manrope_600SemiBold', fontSize: 10 },
  serviceValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  removeText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  reviewLabel: { fontFamily: 'Manrope_500Medium', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  reviewValue: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
  reviewSub: { fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18 },
  divider: { height: 1 },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  consentText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 12, lineHeight: 18 },
  legalLink: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textDecorationLine: 'underline' },
  bar: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
  barRow: { flexDirection: 'row', gap: 12 },
  barBack: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  barBackText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  barNext: { flex: 2, flexDirection: 'row', gap: 8, borderRadius: 14, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  barNextText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
  submitBtn: { borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15 },
});
