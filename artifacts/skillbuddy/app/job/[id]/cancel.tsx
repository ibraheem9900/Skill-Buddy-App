import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { useAppAlert } from '@/context/AlertModalContext';
import BackButton from '@/components/BackButton';
import BrandedLoader from '@/components/BrandedLoader';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useAuth } from '@/context/AuthContext';
import { useJobDetail } from '@/hooks/useJobDetail';
import { useCancelJob } from '@/hooks/useCancelJob';
import { authApi } from '@/services/api';
import {
  formatFeeEur,
  hoursUntilStart,
  resolveCancellationNotice,
} from '@/lib/cancellationFee';
import type { CancellationQuote } from '@/types';
import {
  CANCEL_REASON_MAX_LENGTH,
  canCancelJob,
  cancelJobFailureMessage,
  cancelReasonFieldError,
  cancelResolvedAfterResync,
  isCancelNotAllowed,
  isCancelUnauthorized,
  shouldResyncAfterCancelFailure,
  validateCancelReason,
} from '@/lib/jobCancel';
import { FEEDBACK_DISPUTE_CREATE_ENABLED } from '@/lib/feedback';
import {
  CANCEL_REASONS,
  OTHER_REASON_MAX,
  canSubmitCancelReason,
  cancelReasonFormError,
  isOtherReason,
  resolveCancelReasonPayload,
  type CancelReasonCode,
} from '@/lib/cancelReasons';

/**
 * Cancel Job — POST /api/v1/jobs/{job_id}/cancel (schema JobCancelRequest).
 *
 * REACHED from Job Details → its existing "Cancel Job" action, which the backend's own
 * `is_cancellable` flag already gates. The action list is NOT role-restricted here: the
 * app's own in-progress screen (track.tsx) offers cancelling from a shared status list
 * with no role guard (only its confirmation copy differs), and the API keeps the
 * provider's separate path in POST /jobs/{job_id}/provider-cancel — so `/cancel` with a
 * reason is the route both roles use, and the backend authorises the real party.
 *
 * FREE-TEXT REASON: the contract declares `reason` as a plain 3–255 character string
 * with NO enum, so the screen validates exactly that range before firing, sends the
 * typed text verbatim, and shows the server's own 422 message on the field if it
 * rejects one. `notes` is optional (blank becomes null). No reason list is invented.
 *
 * NO FEE IS QUOTED BEFORE THE RESPONSE: whether a fee applies is whatever the 200
 * returns in `cancellation_fee_charged`, which Job Details renders afterwards.
 *
 * SUBMIT IS SAFE TO PRESS TWICE-ISH: it is disabled while in flight, the hook rejects a
 * second call, and after a network failure the job is re-read FIRST — if it is already
 * cancelled the user is told so instead of being offered a repeat cancel. The typed
 * reason/notes are never cleared by a failure, so a retry sends exactly what was typed.
 */
export default function CancelJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const showAlert = useAppAlert();
  const { user } = useAuth();

  const numericId = /^\d+$/.test(id ?? '') ? Number(id) : null;

  const { status: jobStatus, job, serverMessage, retry, refetch, applyJob } =
    useJobDetail(numericId);
  const { cancelJob, cancelling } = useCancelJob();

  // Item 7 — a single-select list instead of free text. "Other" reveals the
  // only text field; every other choice sends its canonical English label.
  const [reasonCode, setReasonCode] = useState<CancelReasonCode | null>(null);
  const [otherText, setOtherText] = useState('');
  const [notes, setNotes] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);

  /*
   * THE FEE NOTICE — the backend's quote first, the local 24h/12h table only
   * when the quote cannot be read. "Time left" is the job's absolute
   * scheduled_at versus now; the API charge is authoritative, and the estimate
   * is labelled as such on screen because a device clock can be wrong.
   */
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  useEffect(() => {
    if (numericId === null) return;
    let alive = true;
    void authApi
      .getCancellationQuote(numericId)
      .then(({ data }) => {
        if (alive) setQuote(data);
      })
      .catch(() => {
        /* No quote endpoint / network: the local tier still words the notice. */
      });
    return () => {
      alive = false;
    };
  }, [numericId]);

  const notice = useMemo(
    () =>
      resolveCancellationNotice({
        quote,
        hoursLeft: hoursUntilStart(job?.scheduled_at, Date.now()),
      }),
    [quote, job?.scheduled_at]
  );
  const feeLabel = notice.amountCents !== null ? formatFeeEur(notice.amountCents) : null;

  const doCancel = useCallback(async () => {
    if (numericId === null) return;
    setFormError(null);
    setRetryable(false);

    const payloadReason = resolveCancelReasonPayload({ code: reasonCode, otherText });
    if (!payloadReason) return;
    const outcome = await cancelJob(numericId, payloadReason, notes, {
      acknowledgeFee: notice.amountCents !== null,
    });

    if (outcome.ok) {
      // The whole job comes from the response — reason, notes, cancelled_at, the fee
      // flag and every derived flag. Nothing is patched locally.
      applyJob(outcome.job);
      const charged = outcome.job.cancellation_fee_charged && feeLabel;
      showAlert({
        title: t('jobd_cancel_success_title'),
        message: charged
          ? `${t('jobd_cancel_success_msg')}\n\n${t('cancel_fee_charged', { amount: feeLabel })}`
          : t('jobd_cancel_success_msg'),
        icon: 'check-circle',
      });
      router.back();
      return;
    }

    if (outcome.kind === 'busy') return;
    if (isCancelUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A lost response is NOT a blind retry: re-read first, and if the job is already
    // cancelled then the request went through — say so instead of asking again.
    if (outcome.kind === 'network') {
      const refetched = await refetch();
      if (cancelResolvedAfterResync(refetched)) {
        if (refetched) applyJob(refetched);
        showAlert({
          title: t('jobd_cancel_moved_title'),
          message: t('jobd_cancel_moved_msg'),
          icon: 'info',
        });
        router.back();
        return;
      }
      setFormError(cancelJobFailureMessage(outcome, t));
      setRetryable(true);
      return;
    }

    // A refusal means the is_cancellable flag this screen gated on is stale — re-read.
    if (shouldResyncAfterCancelFailure(outcome.kind)) {
      void refetch();
    }

    // 422 for the reason field → put the server's own message on the input.
    if (outcome.kind === 'invalid') {
      const fieldMessage = cancelReasonFieldError(outcome.detail);
      if (fieldMessage) {
        setReasonError(fieldMessage);
        setRetryable(true);
        return;
      }
    }

    if (isCancelNotAllowed(outcome.kind)) {
      setFormError(cancelJobFailureMessage(outcome, t));
      setRetryable(false);
      return;
    }

    // 403 / 404 / 422 / 5xx — the backend's own message wins when it sent one.
    setFormError(cancelJobFailureMessage(outcome, t));
    setRetryable(true);
  }, [numericId, reasonCode, otherText, notes, cancelJob, applyJob, refetch, showAlert, t, router, notice, feeLabel]);

  const submit = useCallback(() => {
    if (cancelling) return;
    const invalid = cancelReasonFormError({ code: reasonCode, otherText });
    if (invalid) {
      setReasonError(t(invalid as any));
      return;
    }
    const payloadReason = resolveCancelReasonPayload({ code: reasonCode, otherText });
    if (!payloadReason) {
      setReasonError(t('jobd_cancel_err_reason_required'));
      return;
    }
    setReasonError(null);
    setFormError(null);
    setRetryable(false);
    // CANCELLATION FEE (Module 7): the fee is shown BEFORE the client confirms,
    // as the first and most prominent line, so nobody cancels without seeing what
    // it costs. The backend still decides whether the fee is actually charged
    // (cancellation_fee_charged); this dialog only promises it up front.
    const feeLine = feeLabel
      ? `${t('cancel_fee_confirm_msg', { amount: feeLabel })}\n\n`
      : '';
    showAlert({
      title: feeLabel ? t('pay_cancel_fee_title') : t('jobd_cancel_confirm_title'),
      message: `${feeLine}${t('jobd_cancel_confirm_msg')}`,
      icon: feeLabel ? 'alert-triangle' : 'help-circle',
      buttons: [
        {
          text: feeLabel
            ? t('cancel_fee_cta', { amount: feeLabel })
            : t('jobd_cancel_confirm_cta'),
          onPress: () => void doCancel(),
        },
        { text: t('job_keep'), style: 'cancel' },
      ],
    });
  }, [cancelling, reasonCode, otherText, showAlert, t, doCancel, feeLabel]);

  /* ------------------------------------------------------------------ states */

  const header = (title: string) => (
    <View style={styles.header}>
      <BackButton />
      <Text style={[styles.headerTitle, { color: c.text }]}>{title}</Text>
      <View style={{ width: 40 }} />
    </View>
  );

  if (numericId === null || jobStatus === 'idle' || jobStatus === 'loading') {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        <BrandedLoader size={44} />
      </View>
    );
  }

  if (jobStatus !== 'ready' || !job) {
    const unavailable = jobStatus === 'notfound' || jobStatus === 'forbidden';
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('job_cancel'))}
        <View style={styles.stateWrap}>
          <Feather name={unavailable ? 'slash' : 'alert-circle'} size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>
            {unavailable ? t('jobd_unavailable_title') : t('jobd_load_error')}
          </Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {unavailable ? serverMessage ?? t('jobd_unavailable_msg') : t('jobd_load_error_sub')}
          </Text>
          <TouchableOpacity style={[styles.stateBtn, { backgroundColor: c.primary }]} onPress={retry}>
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>{t('jobs_retry')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Not cancellable any more: no form to fill in, so say so rather than offering an
  // action the backend would refuse with a 409.
  if (!canCancelJob(job)) {
    return (
      <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
        {header(t('job_cancel'))}
        <View style={styles.stateWrap}>
          <Feather name="lock" size={28} color={c.destructive} />
          <Text style={[styles.stateTitle, { color: c.text }]}>{t('jobd_cancel_blocked_title')}</Text>
          <Text style={[styles.stateSub, { color: c.mutedForeground }]}>
            {t('jobd_cancel_blocked_msg')}
          </Text>
          <TouchableOpacity
            style={[styles.stateBtn, { backgroundColor: c.primary }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.stateBtnText, { color: c.primaryForeground }]}>
              {t('jobd_back_to_jobs')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  /* -------------------------------------------------------------------- form */

  return (
    <View style={[styles.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      {header(t('job_cancel'))}
      {/* FIX (keyboard): in edge-to-edge mode the Android window does not
          resize, so the shared aware scroller (react-native-keyboard-controller,
          already in the APK) lifts the focused field above the keyboard. */}
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={styles.form}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={12}
      >
          <View style={[styles.warnCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <Feather name="alert-triangle" size={16} color={c.destructive} />
            <Text style={[styles.warnText, { color: c.mutedForeground }]}>
              {t('jobd_cancel_warning')}
            </Text>
          </View>

          {feeLabel ? (
            <View style={[styles.feeNotice, { backgroundColor: c.card }]}>
              <Feather name="alert-triangle" size={18} color="#B45309" />
              <View style={{ flex: 1 }}>
                <Text style={styles.feeTitle}>
                  {t('cancel_fee_notice', { amount: feeLabel })}
                </Text>
                <Text style={[styles.feeText, { color: c.mutedForeground }]}>
                  {notice.source === 'estimate'
                    ? t('cancel_fee_notice_estimate')
                    : t('cancel_fee_notice_sub')}
                </Text>
              </View>
            </View>
          ) : null}

          {/* The backend quoted charge_type NONE (e.g. no pilot assigned yet):
              say so plainly, never leave the client guessing. */}
          {!feeLabel && notice.source === 'backend' ? (
            <View style={[styles.feeNotice, { backgroundColor: c.card, borderColor: c.border, borderWidth: 1 }]}>
              <Feather name="check-circle" size={18} color={c.success} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.feeTitle, { color: c.text }]}>{t('cancel_fee_none')}</Text>
                <Text style={[styles.feeText, { color: c.mutedForeground }]}>{
                  t('cancel_fee_none_sub')
                }</Text>
              </View>
            </View>
          ) : null}

          <Text style={[styles.label, { color: c.text }]}>{t('jobd_cancel_reason_label')}</Text>
          <Text style={[styles.hint, { color: c.mutedForeground, marginBottom: 8 }]}>
            {t('cancel_reason_pick')}
          </Text>
          <View style={[styles.reasonList, { borderColor: reasonError ? c.destructive : c.border, backgroundColor: c.card }]}>
            {CANCEL_REASONS.map((option, index) => {
              const selected = reasonCode === option.code;
              return (
                <TouchableOpacity
                  key={option.code}
                  style={[
                    styles.reasonRow,
                    index < CANCEL_REASONS.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.border },
                  ]}
                  onPress={() => {
                    setReasonCode(option.code);
                    setReasonError(null);
                  }}
                  disabled={cancelling}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[
                      styles.radio,
                      { borderColor: selected ? c.primary : c.border },
                    ]}
                  >
                    {selected ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
                  </View>
                  <Text style={[styles.reasonText, { color: selected ? c.text : c.mutedForeground }]}>
                    {t(option.labelKey as any)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isOtherReason(reasonCode) ? (
            <>
              <TextInput
                style={[
                  styles.input,
                  styles.textarea,
                  {
                    backgroundColor: c.card,
                    color: c.text,
                    borderColor: reasonError ? c.destructive : c.border,
                    marginTop: 12,
                  },
                ]}
                value={otherText}
                onChangeText={(v) => {
                  setOtherText(v);
                  if (reasonError) setReasonError(null);
                }}
                placeholder={t('cancel_reason_other_placeholder')}
                placeholderTextColor={c.mutedForeground}
                multiline
                textAlignVertical="top"
                maxLength={OTHER_REASON_MAX}
                editable={!cancelling}
              />
              <View style={styles.metaRow}>
                <Text style={[styles.hint, { color: reasonError ? c.destructive : c.mutedForeground }]}>
                  {reasonError ?? t('cancel_reason_other_hint')}
                </Text>
                <Text style={[styles.counter, { color: c.mutedForeground }]}>
                  {otherText.length}/{OTHER_REASON_MAX}
                </Text>
              </View>
            </>
          ) : reasonError ? (
            <Text style={[styles.hint, { color: c.destructive, marginTop: 6 }]}>{reasonError}</Text>
          ) : null}

          <Text style={[styles.label, { color: c.text }]}>{t('jobd_cancel_notes_label')}</Text>
          <TextInput
            style={[
              styles.input,
              styles.textarea,
              { backgroundColor: c.card, color: c.text, borderColor: c.border },
            ]}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('jobd_cancel_notes_ph')}
            placeholderTextColor={c.mutedForeground}
            multiline
            textAlignVertical="top"
            editable={!cancelling}
          />

          {formError ? (
            <View style={[styles.errorBox, { borderColor: c.destructive }]}>
              <Feather name="alert-circle" size={16} color={c.destructive} />
              <Text style={[styles.errorText, { color: c.destructive }]}>{formError}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[
              styles.submit,
              { backgroundColor: c.destructive },
              (cancelling || !canSubmitCancelReason({ code: reasonCode, otherText })) &&
                styles.submitBusy,
            ]}
            onPress={submit}
            disabled={cancelling || !canSubmitCancelReason({ code: reasonCode, otherText })}
            activeOpacity={0.85}
          >
            {cancelling ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Feather name="x-circle" size={16} color="#FFFFFF" />
            )}
            <Text style={styles.submitText}>
              {cancelling ? t('jobd_cancel_busy') : t('jobd_cancel_submit')}
            </Text>
          </TouchableOpacity>

          {/* CANCELLATION FEEDBACK — hidden while the create API is a stub, so
              nobody taps through to a form that cannot submit. The context
              follows the real side of the job — owner → CLIENT_CANCELLATION,
              the assigned pilot → PROVIDER_CANCELLATION. */}
          {FEEDBACK_DISPUTE_CREATE_ENABLED ? (
          <TouchableOpacity
            style={[styles.feedbackLink, { borderColor: c.border }]}
            onPress={() => {
              const isOwner = user?.id != null && String(job.client_id) === String(user.id);
              const context = isOwner ? 'CLIENT_CANCELLATION' : 'PROVIDER_CANCELLATION';
              router.push(
                `/feedback/${context}?jobId=${job.id}&role=${isOwner ? 'CLIENT' : 'PROVIDER'}` as any
              );
            }}
            activeOpacity={0.85}
          >
            <Feather name="message-square" size={15} color={c.mutedForeground} />
            <Text style={[styles.feedbackLinkText, { color: c.mutedForeground }]}>
              {t('fb_entry_cancel')}
            </Text>
          </TouchableOpacity>
          ) : null}

          {retryable && !cancelling ? (
            <TouchableOpacity
              style={[styles.retry, { borderColor: c.border }]}
              onPress={() => void doCancel()}
              activeOpacity={0.85}
            >
              <Feather name="refresh-cw" size={15} color={c.text} />
              <Text style={[styles.retryText, { color: c.text }]}>{t('jobs_retry')}</Text>
            </TouchableOpacity>
          ) : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  headerTitle: { fontFamily: 'Manrope_700Bold', fontSize: 17, flex: 1, textAlign: 'center' },
  form: { padding: 16, paddingBottom: 40, gap: 4 },
  warnCard: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  warnText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  feeNotice: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 14,
    padding: 14,
    marginTop: 8,
  },
  feeTitle: { fontFamily: 'Manrope_700Bold', fontSize: 14, color: '#B45309' },
  feeText: { fontFamily: 'Manrope_400Regular', fontSize: 11.5, lineHeight: 16, marginTop: 3 },
  label: { fontFamily: 'Manrope_600SemiBold', fontSize: 14, marginTop: 12, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: 'Manrope_400Regular',
    fontSize: 14,
  },
  textarea: { minHeight: 96 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  hint: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 11 },
  counter: { fontFamily: 'Manrope_500Medium', fontSize: 11 },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginTop: 16,
  },
  errorText: { flex: 1, fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 19 },
  submit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 24,
  },
  reasonList: { borderWidth: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: 'transparent' },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  reasonText: { flex: 1, fontFamily: 'Manrope_500Medium', fontSize: 14, lineHeight: 19 },
  submitBusy: { opacity: 0.5 },
  submitText: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: '#FFFFFF' },
  retry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 12,
  },
  retryText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  feedbackLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 12,
  },
  feedbackLinkText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  stateTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16, textAlign: 'center' },
  stateSub: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  stateBtn: { marginTop: 8, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 22 },
  stateBtnText: { fontFamily: 'Manrope_700Bold', fontSize: 14 },
});
