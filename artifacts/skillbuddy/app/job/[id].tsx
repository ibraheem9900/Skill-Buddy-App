import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { resolveBackAction } from '@/lib/backNavigation';
import { ActivityIndicator, Alert, FlatList, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter, useRoute } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTheme } from '@/context/ThemeContext';
import { useLanguage } from '@/context/LanguageContext';
import { planTouchesJob, subscribeMoneyRefresh } from '@/lib/moneyEvents';
import BackButton from '@/components/BackButton';
import { calculateProviderScore } from '@/lib/scoring';
import CountdownTimer from '@/components/CountdownTimer';
import { canProviderSubmitBid } from '@/lib/bid';

import EmptyState from '@/components/EmptyState';
import BrandedLoader from '@/components/BrandedLoader';
import { useAppAlert } from '@/context/AlertModalContext';
import { useJobDetail } from '@/hooks/useJobDetail';
import { useTaskFeedbackCounts } from '@/hooks/useTaskFeedback';
import { useFeedbackOptionLabels } from '@/hooks/useFeedbackOptionLabels';
import JobReviewsCard from '@/components/JobReviewsCard';
import ClientProfileCard from '@/components/ClientProfileCard';
import JobOffersSection from '@/components/JobOffersSection';
import { resolveJobStatus } from '@/lib/jobStatus';
import { jobTaskWindows } from '@/lib/bidTimes';
import { getRememberedProvider } from '@/lib/publicProfiles';
import { providerDisplayName } from '@/lib/profileDisplay';
import useRepostNotice from '@/hooks/useRepostNotice';
import { usePublishJob } from '@/hooks/usePublishJob';
import { useRestartJobTimer } from '@/hooks/useRestartJobTimer';
import { useConvertJobToRegular } from '@/hooks/useConvertJobToRegular';
import { useConvertJobToUrgent } from '@/hooks/useConvertJobToUrgent';
import { useAssignProvider } from '@/hooks/useAssignProvider';
import { useConfirmPayment } from '@/hooks/useConfirmPayment';
import { useStartJob } from '@/hooks/useStartJob';
import { useCompleteJob } from '@/hooks/useCompleteJob';
import { useProviderCancelJob } from '@/hooks/useProviderCancelJob';
import { useRemoveJobAttachment } from '@/hooks/useRemoveJobAttachment';
import { useRole } from '@/context/RoleContext';
import { useAuth } from '@/context/AuthContext';
import {
  jobStatusLabelKey,
  jobStatusTone,
  parseExpectedHours,
  type JobStatusTone,
} from '@/lib/jobList';
import { isDraftJob, publishErrorKey } from '@/lib/jobPublish';
import { canAddJobAddress } from '@/lib/jobAddress';
import { FEEDBACK_DISPUTE_CREATE_ENABLED } from '@/lib/feedback';
import { formatAddressLine } from '@/lib/addressFormat';
import { canClientCancelJob } from '@/lib/jobCancel';
import {
  canProviderCancelJob,
  isProviderCancelNotAllowed,
  isProviderCancelUnauthorized,
  providerCancelFailureMessage,
  providerCancelResolvedAfterResync,
  providerCancelSuccessMessage,
  shouldResyncAfterProviderCancelFailure,
} from '@/lib/providerCancel';
import { canDeclineJob } from '@/lib/providerDecline';
import { canPauseJob } from '@/lib/jobPause';
import { canProviderPauseJob } from '@/lib/providerPause';
import { canReportBlocker } from '@/lib/jobBlocker';
import {
  attachmentRemovedAfterResync,
  canRemoveJobAttachment,
  isAttachmentAlreadyGone,
  isAttachmentUnauthorized,
  removeAttachmentFailureMessage,
  shouldResyncAfterAttachmentFailure,
  withoutAttachment,
} from '@/lib/jobAttachment';
import { classifyMediaType, hasUsableUrl } from '@/lib/serviceMedia';
import { canUpdateJobAddress, jobHasAddress } from '@/lib/jobAddressUpdate';
import { isRestartNotAllowed, restartTimerFailureMessage } from '@/lib/jobRestartTimer';
import {
  canConvertJobToRegular,
  canConvertJobToUrgent,
  convertToRegularFailureMessage,
  convertToUrgentFailureMessage,
  isConvertNotAllowed,
  isConvertUnauthorized,
  shouldResyncAfterConvertFailure,
} from '@/lib/jobConvert';
import {
  assignProviderFailureMessage,
  canAssignProvider,
  isAssignNotAllowed,
  isAssignUnauthorized,
  isValidProviderId,
  shouldResyncAfterAssignFailure,
} from '@/lib/jobAssign';
import {
  canConfirmPayment,
  confirmPaymentFailureMessage,
  isPaymentNotAllowed,
  isPaymentUnauthorized,
  paymentResolvedAfterResync,
  shouldResyncAfterPaymentFailure,
} from '@/lib/jobPayment';
import {
  canStartJob,
  isStartNotAllowed,
  isStartUnauthorized,
  shouldResyncAfterStartFailure,
  startJobFailureMessage,
  startResolvedAfterResync,
} from '@/lib/jobStart';
import {
  canCompleteJob,
  completeJobFailureMessage,
  completeResolvedAfterResync,
  isCompleteNotAllowed,
  isCompleteUnauthorized,
  shouldResyncAfterCompleteFailure,
} from '@/lib/jobComplete';
import {
  JOB_ACTION_LABEL_KEY,
  biddingDeadline,
  formatDate,
  formatDateTime,
  isJobCancelledStatus,
  isJobCompleted,
  isJobPausedStatus,
  isProviderAssigned,
  mergedSlotRanges,
  milestoneStatusLabelKey,
  parseIsoDate,
  taskExpectedHours,
  totalTaskHours,
  visibleJobActions,
  type JobActionId,
} from '@/lib/jobDetail';
import { sanitizeRichText } from '@/lib/sanitizeRichText';
import { useJobPermissions } from '@/hooks/useJobPermissions';
import { existingCoordinates } from '@/lib/coordinates';
import { formatDistance } from '@/lib/distance';
import { splitTable } from '@/lib/jobSchedule';
import {
  clockOf,
  formatDayLabel,
  formatLocalDateTime,
  formatTimeLabel,
  formatWindowLabel,
  localStartOf,
  parseScheduleSegments,
  segmentsForTasks,
  stripScheduleBlock,
} from '@/lib/timeSlots';
import type { Bid, BidProvider } from '@/types';
import { isMockPaymentJobId, PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';
import InvoiceBreakdown from '@/components/InvoiceBreakdown';
import PaymentOptionsReadOnly from '@/components/PaymentOptionsReadOnly';
import PaymentJobDetailsScreen from '@/features/payments/screens/PaymentJobDetailsScreen';

type SortMode = 'recommended' | 'lowPrice' | 'highRating' | 'distance' | 'badge';

/**
 * Split a list into pairs, so a grid renders as rows of two.
 *
 * WHY (alignment fix): the info tiles and the action buttons must span EXACTLY
 * the same content width as the full-width buttons and the cards. Percentage
 * widths plus margins could not guarantee that — the right edge stopped a few dp
 * short — while two flex:1 children with a fixed gap inside one row always fill
 * that row precisely. An odd list leaves one child in the last row, which
 * `flex: 1` stretches to the full width.
 */
function chunkPairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += 2) {
    rows.push(items.slice(index, index + 2));
  }
  return rows;
}

/**
 * Route entry for /job/[id].
 *
 * The payment demo job (`/job/pay-demo`) is SHORT LISTED and renders the payment
 * job-details screen (live countdown + "Complete payment"). Every other id —
 * every real server job and the mock catalogue — keeps the bidding dashboard
 * below untouched, so the payment feature cannot alter the live job flow.
 */
export default function JobDetailsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const jobId = Array.isArray(id) ? id[0] : id;
  // The demo job renders the mock payment details ONLY while the payment UI is
  // switched on; with it off the id falls through to the real job screen, which
  // reports an invalid/not-found id instead of a fixture.
  if (PAYMENT_UI_ENABLED && isMockPaymentJobId(jobId)) {
    return <PaymentJobDetailsScreen jobId={jobId as string} />;
  }
  return <BiddingDashboardScreen />;
}

function BiddingDashboardScreen() {
  // `providerId` is optional and only ever comes from the offers/bids list the
  // client picked a provider on (see the Assign Provider block below).
  const { id, providerId: providerIdParam } = useLocalSearchParams<{
    id: string;
    providerId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const route = useRoute();
  const { colors: c } = useTheme();
  const { t, language } = useLanguage();
  // Translated tables for the LOCAL schedule labels (never Intl, never UTC).
  const scheduleMonths = useMemo(() => splitTable(t('post_sched_months')), [t]);
  const scheduleWeekdays = useMemo(() => splitTable(t('post_sched_weekdays')), [t]);
  const scheduleMeridiem = useMemo(
    () => ({ am: t('post_sched_am'), pm: t('post_sched_pm') }),
    [t]
  );
  const showAlert = useAppAlert();
  const confirmRepost = useRepostNotice();

  // A NUMERIC id is a server job (navigated to as `/job/<id>`); the mock
  // catalogue uses 'j1'/'j2' and keeps the local bidding dashboard below,
  // untouched. The list card carries only the LIGHT summary, so the detail
  // is fetched here in full — never seeded from the list row.
  const numericId = /^\d+$/.test(id ?? '') ? Number(id) : null;
  const isServer = numericId !== null;
  const {
    status: detailStatus,
    job: serverJob,
    serverMessage,
    retry: retryServerJob,
    refetch: refetchServerJob,
    applyJob: applyServerJob,
  } = useJobDetail(isServer ? numericId : null);

  // Task feedback history: ONE cached read per Task, used only for the count
  // badge on each Task card. Failures stay silent — a missing badge must never
  // break this screen, and the history screen reports its own errors.
  const taskIds = useMemo(
    () => (serverJob?.milestones ?? []).map((task) => task.id),
    [serverJob]
  );
  const taskFeedbackCounts = useTaskFeedbackCounts(isServer ? numericId : null, taskIds);

  // Reviews: the Reviews card reads GET /jobs/{id}/reviews itself; this only
  // provides the id → label lookup for its selected_options chips (the same
  // session-cached GET /feedback/options the form uses).
  const reviewOptionLabels = useFeedbackOptionLabels();

  // PART 5: refetch whenever the screen regains focus, so returning from any
  // other screen never leaves stale data on display. This doubles as the
  // initial load; `refetch` only shows the full-screen loader when there is
  // nothing cached to render, so a focus refresh never blanks the view.
  useFocusEffect(
    useCallback(() => {
      if (!isServer) return;
      void refetchServerJob();
    }, [isServer, refetchServerJob])
  );

  // A money event naming THIS job (payment.pending/succeeded/failed/disputed/
  // refunded, invoice.created/overdue, escrow.*) re-reads it, so the status on
  // screen is always the server's own — never one inferred from the event name.
  // A resync (reconnect / app resume) has no id and makes every open job
  // re-read its own.
  useEffect(
    () =>
      subscribeMoneyRefresh('jobDetail', (plan) => {
        if (!planTouchesJob(plan, numericId)) return;
        void refetchServerJob();
      }),
    [numericId, refetchServerJob]
  );

  // ── Publish a DRAFT job (POST /api/v1/jobs/{job_id}/publish) ─────────────
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { publish, publishing } = usePublishJob();

  // A 401 is only observable here AFTER the shared client refreshed the token
  // and replayed once; if that refresh failed the session has already been
  // cleared. Server jobs then belong to nobody, so send the user to login
  // rather than leaving a screen that can neither load nor publish. Mock
  // 'j1'/'j2' jobs are deliberately unaffected.
  useEffect(() => {
    if (!isServer || authLoading) return;
    if (!isAuthenticated) router.replace('/(auth)/login' as any);
  }, [isServer, authLoading, isAuthenticated, router]);

  const doPublish = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await publish(numericId);

    if (outcome.ok) {
      // The server's own object replaces ours: status, is_bidding_open and the
      // bidding window all come from the response, so the countdown starts
      // from the real remaining_bidding_seconds / bidding_ends_at.
      applyServerJob(outcome.job);
      showAlert({
        title: t('post_publish_title'),
        message: t('post_publish_msg'),
        icon: 'check-circle',
      });
      return;
    }

    // A publish is already running — the caller must not treat this as an error.
    if (outcome.kind === 'busy') return;
    if (outcome.kind === 'unauthorized') {
      router.replace('/(auth)/login' as any);
      return;
    }

    // The job stays DRAFT (nothing local was touched) and the button stays
    // enabled, so the user can simply try again.
    showAlert({
      title: t('pub_err_title'),
      // The backend's own readable text wins when it sent one.
      message: outcome.message ?? t(publishErrorKey(outcome.kind)),
      icon: 'alert-triangle',
    });
  }, [numericId, publish, applyServerJob, showAlert, t, router]);

  // Publishing opens bidding and is not reversible from here, so it always
  // goes through an explicit confirmation.
  const confirmPublish = useCallback(() => {
    if (publishing) return;
    showAlert({
      title: t('pub_confirm_title'),
      message: t('pub_confirm_msg'),
      icon: 'radio',
      buttons: [
        { text: t('pub_confirm_cta'), onPress: () => void doPublish() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [publishing, showAlert, t, doPublish]);

  // ── Restart the bidding timer (POST /api/v1/jobs/{job_id}/restart-timer) ─
  // The action is only offered while the BACKEND's can_restart_timer is true
  // (see visibleJobActions below), so the restart limit is enforced by the
  // server's own flag — never by counting restarts on the client.
  // (`requestRestartTimer` is the server call; the mock catalogue further down
  // keeps its own local `restartTimer` and is deliberately untouched.)
  const { restartTimer: requestRestartTimer, restarting } = useRestartJobTimer();

  const doRestartTimer = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await requestRestartTimer(numericId);

    if (outcome.ok) {
      // The server's own job replaces ours: the new bidding_ends_at,
      // remaining_bidding_seconds, timer_restart_count and the re-evaluated
      // can_restart_timer are ALL read from the response. Nothing is incremented
      // or recomputed here, and the countdown re-anchors to the new deadline.
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_restart_success_title'),
        // The backend's own message wins when it sent one.
        message: outcome.message ?? t('jobd_restart_success_msg'),
        icon: 'refresh-cw',
      });
      return;
    }

    // A restart is already running — the caller must not report it as an error.
    if (outcome.kind === 'busy') return;
    if (outcome.kind === 'unauthorized') {
      router.replace('/(auth)/login' as any);
      return;
    }

    // The job and the running countdown are left EXACTLY as they were on any
    // failure, so retrying is always safe.
    if (isRestartNotAllowed(outcome.kind)) {
      // Distinct copy for the "not allowed right now" case instead of a generic
      // error, since that is a different kind of outcome for the user.
      showAlert({
        title: t('jobd_restart_limit_title'),
        message: outcome.message ?? t('jobd_restart_limit_msg'),
        icon: 'slash',
      });
      return;
    }

    showAlert({
      title: t('jobd_restart_err_title'),
      message: restartTimerFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doRestartTimer() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, requestRestartTimer, applyServerJob, showAlert, t, router]);

  // Restarting moves the bidding deadline, so it is confirmed first — the same
  // pattern the Publish action uses for its one-shot, not-trivial action.
  const confirmRestartTimer = useCallback(() => {
    if (restarting) return;
    showAlert({
      title: t('jobd_restart_confirm_title'),
      message: t('jobd_restart_confirm_msg'),
      icon: 'refresh-cw',
      buttons: [
        { text: t('jobd_restart_confirm_cta'), onPress: () => void doRestartTimer() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [restarting, showAlert, t, doRestartTimer]);

  // ── Convert an URGENT job back to REGULAR ─────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/convert-to-regular.) Same shape of action as
  // Restart Timer: protected, body-less, returns { message, job }.
  // (`requestConvertToRegular` is the server call; the mock catalogue further down
  // keeps its own local `convertToRegular` and is deliberately untouched.)
  const { convertToRegular: requestConvertToRegular, converting } = useConvertJobToRegular();

  const doConvertToRegular = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await requestConvertToRegular(numericId);

    if (outcome.ok) {
      // The WHOLE job from the response replaces ours — request_type / is_urgent
      // plus every derived flag (is_bidding_open, can_restart_timer,
      // can_convert_to_urgent, remaining_bidding_seconds). Nothing is patched
      // locally, and the timer/terms re-render from the response's own fields.
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_convert_success_title'),
        // The backend's own message wins when it sent one.
        message: outcome.message ?? t('jobd_convert_success_msg'),
        icon: 'clock',
      });
      return;
    }

    // A conversion is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isConvertUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A refusal means the flags we gated on are stale (that is why the server said
    // no), so re-read the job. Nothing is patched optimistically in the meantime.
    if (shouldResyncAfterConvertFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isConvertNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_convert_notallowed_title'),
        message: convertToRegularFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    showAlert({
      title: t('jobd_convert_err_title'),
      message: convertToRegularFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doConvertToRegular() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, requestConvertToRegular, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Converting changes the job's terms (urgency, and with it the bidding window the
  // backend applies), so it is confirmed first — the same pattern Publish and
  // Restart Timer use.
  const confirmConvertToRegular = useCallback(() => {
    if (converting) return;
    showAlert({
      title: t('jobd_convert_confirm_title'),
      message: t('jobd_convert_confirm_msg'),
      icon: 'clock',
      buttons: [
        { text: t('jobd_convert_confirm_cta'), onPress: () => void doConvertToRegular() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [converting, showAlert, t, doConvertToRegular]);

  // ── Convert a REGULAR job to URGENT ───────────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/convert-to-urgent.) The exact reverse of the
  // conversion above: same shape of action, opposite flag, its own copy.
  const { convertToUrgent: requestConvertToUrgent, converting: convertingToUrgent } =
    useConvertJobToUrgent();

  const doConvertToUrgent = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await requestConvertToUrgent(numericId);

    if (outcome.ok) {
      // The WHOLE job from the response replaces ours — request_type / is_urgent
      // plus every derived flag AND the bidding window the backend applied for the
      // new urgency (bidding_ends_at / remaining_bidding_seconds). Nothing about the
      // new terms is computed here: convert-to-urgent's effect on timing and fees is
      // not documented, so the response's own fields are what the screen renders.
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_urgent_success_title'),
        // The backend's own message wins when it sent one.
        message: outcome.message ?? t('jobd_urgent_success_msg'),
        icon: 'zap',
      });
      return;
    }

    // A conversion is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isConvertUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A refusal means the flags we gated on are stale (that is why the server said
    // no), so re-read the job. Nothing is patched optimistically in the meantime.
    if (shouldResyncAfterConvertFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isConvertNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_urgent_notallowed_title'),
        message: convertToUrgentFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    showAlert({
      title: t('jobd_urgent_err_title'),
      message: convertToUrgentFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doConvertToUrgent() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, requestConvertToUrgent, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Converting to urgent changes the job's terms (urgency, and the bidding window
  // the backend applies), so it is confirmed first — the same pattern Publish,
  // Restart Timer and Convert to Regular use.
  const confirmConvertToUrgent = useCallback(() => {
    if (convertingToUrgent) return;
    showAlert({
      title: t('jobd_urgent_confirm_title'),
      message: t('jobd_urgent_confirm_msg'),
      icon: 'zap',
      buttons: [
        { text: t('jobd_urgent_confirm_cta'), onPress: () => void doConvertToUrgent() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [convertingToUrgent, showAlert, t, doConvertToUrgent]);

  // ── Assign a provider to this job ─────────────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/assign-provider.) The provider id is NOT invented
  // here: it arrives on the route (`/job/{id}?providerId=<id>`) from the screen
  // that lists the job's offers — GET /api/v1/jobs/{job_id}/bids returns
  // BidResponse.provider.id. That list is not connected yet (a separate task), so
  // until it is, the action only appears when a real id is handed in.
  const rawProviderId = Array.isArray(providerIdParam) ? providerIdParam[0] : providerIdParam;
  const providerId = /^\d+$/.test(rawProviderId ?? '') ? Number(rawProviderId) : null;
  const { assignProvider, assigning } = useAssignProvider();

  const doAssignProvider = useCallback(async () => {
    if (numericId === null || !isValidProviderId(providerId)) return;
    const outcome = await assignProvider(numericId, providerId);

    if (outcome.ok) {
      // The 200 body IS the job (no { message, job } envelope on this endpoint), so
      // it is adopted directly: assigned_provider_id / assigned_at plus everything
      // that changes with them — status, is_bidding_open, is_editable, the can_*
      // flags and therefore the action buttons and the bidding timer.
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_assign_success_title'),
        message: t('jobd_assign_success_msg', { id: outcome.providerId }),
        icon: 'user-check',
      });
      return;
    }

    // An assignment is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isAssignUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A refusal means the state we gated on is stale (already assigned is the likely
    // reason), so re-read the job. Nothing local was changed in the meantime.
    if (shouldResyncAfterAssignFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isAssignNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_assign_notallowed_title'),
        message: assignProviderFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    // 422 (e.g. an unknown/ineligible provider) — the backend's own message wins,
    // so the client sees exactly why the provider was rejected.
    showAlert({
      title: t('jobd_assign_err_title'),
      message: assignProviderFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doAssignProvider() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, providerId, assignProvider, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Assigning hands the job to a provider and closes bidding — significant and not
  // reversible from here, so it is confirmed first.
  const confirmAssignProvider = useCallback(() => {
    if (assigning) return;
    showAlert({
      title: t('jobd_assign_confirm_title'),
      message: t('jobd_assign_confirm_msg', { id: providerId ?? 0 }),
      icon: 'user-plus',
      buttons: [
        { text: t('jobd_assign_confirm_cta'), onPress: () => void doAssignProvider() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [assigning, showAlert, t, providerId, doAssignProvider]);

  // ── Confirm payment for this job ───────────────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/confirm-payment.) NO body is sent: the live spec
  // declares only the job_id path parameter and no amount / payment method is
  // accepted, so none is invented here. The action is offered only while the
  // backend's own status is PAYMENT_PENDING (there is no can_confirm_payment flag),
  // and the 200 body IS the job — no { message, job } envelope — so it is adopted
  // directly and the countdown re-anchors to the new bidding window by itself.
  const { confirmPayment, confirming } = useConfirmPayment();

  const doConfirmPayment = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await confirmPayment(numericId);

    if (outcome.ok) {
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_pay_success_title'),
        message: t('jobd_pay_success_msg'),
        icon: 'check-circle',
      });
      return;
    }

    // A confirmation is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isPaymentUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A lost response is NOT a blind retry: money is involved, so the job is
    // re-read first. If it is no longer PAYMENT_PENDING the confirmation already
    // went through — say so instead of offering a Retry that would fire a second
    // confirmation at an already-paid job.
    if (outcome.kind === 'network') {
      const refetched = await refetchServerJob();
      if (paymentResolvedAfterResync(refetched)) {
        showAlert({
          title: t('jobd_pay_already_title'),
          message: t('jobd_pay_already_msg'),
          icon: 'info',
        });
        return;
      }
    }

    // A refusal means the status this screen gated on is stale (already confirmed
    // is the likely reason), so re-sync. Nothing local was changed meanwhile.
    if (shouldResyncAfterPaymentFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isPaymentNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_pay_notallowed_title'),
        message: confirmPaymentFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    // 422 / 403 / 404 / 5xx / network — the backend's own message wins when it
    // sent one, so the client reads exactly why the payment was rejected.
    showAlert({
      title: t('jobd_pay_err_title'),
      message: confirmPaymentFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doConfirmPayment() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, confirmPayment, applyServerJob, showAlert, t, router, refetchServerJob]);

  // This action moves money, so it is confirmed first and can never fire twice
  // (the button is disabled while in flight and the hook rejects a second call).
  const confirmConfirmPayment = useCallback(() => {
    if (confirming) return;
    showAlert({
      title: t('jobd_pay_confirm_title'),
      message: t('jobd_pay_confirm_msg'),
      icon: 'credit-card',
      buttons: [
        { text: t('jobd_pay_confirm_cta'), onPress: () => void doConfirmPayment() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [confirming, showAlert, t, doConfirmPayment]);

  // ── Start the job (PROVIDER only) ──────────────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/start.) NO body is sent — the live spec declares
  // only the job_id path parameter. This is the provider's action (see
  // app/job/[id]/track.tsx, where start sits behind `isProvider`, between "I've
  // arrived" and "Mark as done"), so it is gated on the active role AND on the job
  // still sitting in PROVIDER_ASSIGNED — the one lifecycle status that means
  // "provider assigned, payment settled, work not started" (there is no
  // can_start_job flag). The 200 IS the job, so it is adopted directly.
  const { activeRole } = useRole();
  /**
   * THE permission matrix (lib/jobPermissions). The backend's `is_editable` /
   * `can_restart_timer` / `can_convert_*` flags describe the JOB, not the
   * viewer — a pilot looking at someone else's open job used to inherit every
   * owner action because the screen trusted those flags alone. Every owner
   * action now needs isOwner. Ownership is `job.client_id === user.id`, NOT the
   * active role: an owner who last used PILOT mode still owns their own job.
   */
  const perms = useJobPermissions(serverJob);
  /** Handler-level guard: visibility is not the only check. */
  const ownerOnly = (fn: () => void) => () => {
    if (!perms.isOwner) return;
    fn();
  };
  const { startJob, starting } = useStartJob();

  const doStartJob = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await startJob(numericId);

    if (outcome.ok) {
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_start_success_title'),
        message: t('jobd_start_success_msg'),
        icon: 'play-circle',
      });
      return;
    }

    // A start is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isStartUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A lost response is NOT a blind retry: the job is re-read first and, if it has
    // left the startable state, the request is treated as already carried out rather
    // than offered again (a second start is what the backend rejects).
    if (outcome.kind === 'network') {
      const refetched = await refetchServerJob();
      if (startResolvedAfterResync(refetched)) {
        showAlert({
          title: t('jobd_start_moved_title'),
          message: t('jobd_start_moved_msg'),
          icon: 'info',
        });
        return;
      }
    }

    // A refusal means the state we gated on is stale (already started is the likely
    // reason), so re-read the job. Nothing local was changed in the meantime.
    if (shouldResyncAfterStartFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isStartNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_start_notallowed_title'),
        message: startJobFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    // 422 / 403 / 404 / 5xx / network — the backend's own message wins when it sent
    // one (e.g. "you are not the assigned provider"), so it reads exactly as sent.
    showAlert({
      title: t('jobd_start_err_title'),
      message: startJobFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doStartJob() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, startJob, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Starting begins the work and is not undone from here, so it is confirmed first
  // and can never fire twice (the button is disabled while in flight and the hook
  // rejects a second call).
  const confirmStartJob = useCallback(() => {
    if (starting) return;
    showAlert({
      title: t('jobd_start_confirm_title'),
      message: t('jobd_start_confirm_msg'),
      icon: 'play-circle',
      buttons: [
        { text: t('jobd_start_confirm_cta'), onPress: () => void doStartJob() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [starting, showAlert, t, doStartJob]);

  // ── Mark the job done (PROVIDER only) ──────────────────────────────────────
  // (POST /api/v1/jobs/{job_id}/complete.) NO body is sent — the live spec declares
  // only the job_id path parameter, so nothing (`completed_at`, a rating, a review) is
  // invented. This is the provider's action (app/job/[id]/track.tsx gates "Mark as
  // Done" behind `isProvider` at `in_progress`, and its own copy tells the client it
  // will be asked to review afterwards), so it is gated on the active role AND on the
  // job still being IN_PROGRESS — the state Start Job produces. The 200 IS the job,
  // so it is adopted directly and the follow-up review is left to its own task.
  const { completeJob, completing } = useCompleteJob();

  const doCompleteJob = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await completeJob(numericId);

    if (outcome.ok) {
      applyServerJob(outcome.job);
      showAlert({
        title: t('jobd_complete_success_title'),
        message: t('jobd_complete_success_msg'),
        icon: 'check-circle',
      });
      return;
    }

    // A completion is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isCompleteUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A lost response is NOT a blind retry: the job is re-read first and, if it has
    // left the completable state, the request is treated as already carried out rather
    // than offered again (a second completion is what the backend rejects).
    if (outcome.kind === 'network') {
      const refetched = await refetchServerJob();
      if (completeResolvedAfterResync(refetched)) {
        showAlert({
          title: t('jobd_complete_moved_title'),
          message: t('jobd_complete_moved_msg'),
          icon: 'info',
        });
        return;
      }
    }

    // A refusal means the state we gated on is stale (already completed is the likely
    // reason), so re-read the job. Nothing local was changed in the meantime.
    if (shouldResyncAfterCompleteFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isCompleteNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_complete_notallowed_title'),
        message: completeJobFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    // 422 / 403 / 404 / 5xx / network — the backend's own message wins when it sent
    // one (e.g. "you are not the assigned provider"), so it reads exactly as sent.
    showAlert({
      title: t('jobd_complete_err_title'),
      message: completeJobFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doCompleteJob() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, completeJob, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Finishing the work is not undone from here, so it is confirmed first and can never
  // fire twice (the button is disabled while in flight and the hook rejects a second
  // call).
  const confirmCompleteJob = useCallback(() => {
    if (completing) return;
    showAlert({
      title: t('jobd_complete_confirm_title'),
      message: t('jobd_complete_confirm_msg'),
      icon: 'check-circle',
      buttons: [
        { text: t('jobd_complete_confirm_cta'), onPress: () => void doCompleteJob() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [completing, showAlert, t, doCompleteJob]);

  // ── Withdraw from an assigned job (PROVIDER only) ──────────────────────────
  // (POST /api/v1/jobs/{job_id}/provider-cancel — Swagger "Provider Cancel After
  // Acceptance".) NO body is sent (the live spec declares only the job_id path
  // parameter), and the 200 is the WRAPPED { message, job } envelope — unlike the
  // client's /cancel, whose 200 IS the job — so the job is read from data.job and the
  // backend's own message is used for the toast. This is the provider's route (the
  // client's cancellation is POST /jobs/{id}/cancel, opened as its own screen), so it
  // is gated on the active role AND on the job still being assigned and unfinished.
  // Whether the job reopens for bidding or becomes cancelled is whatever the response
  // says — nothing is assumed.
  const { providerCancelJob, providerCancelling } = useProviderCancelJob();

  const doProviderCancel = useCallback(async () => {
    if (numericId === null) return;
    const outcome = await providerCancelJob(numericId);

    if (outcome.ok) {
      // The returned job is the source of truth: status, assigned_provider_id,
      // is_bidding_open, the can_* flags, cancelled_at and cancellation_fee_charged
      // all come from it — the provider-only actions disappear from those flags.
      applyServerJob(outcome.job);
      // The backend's own message wins; a fee is only ever REPORTED, never guessed.
      const feeNotice = outcome.job.cancellation_fee_charged
        ? `\n\n${t('jobd_cancel_fee')}`
        : '';
      showAlert({
        title: t('jobd_pcancel_success_title'),
        message: `${providerCancelSuccessMessage(outcome.message, t)}${feeNotice}`,
        icon: 'check-circle',
      });
      return;
    }

    // A cancellation is already running — not an error.
    if (outcome.kind === 'busy') return;
    if (isProviderCancelUnauthorized(outcome.kind)) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // A lost response is NOT a blind retry: the job is re-read first and, if it has
    // left the provider-cancellable window, the request is treated as already carried
    // out rather than offered again (a second cancel is what the backend rejects).
    if (outcome.kind === 'network') {
      const refetched = await refetchServerJob();
      if (providerCancelResolvedAfterResync(refetched)) {
        showAlert({
          title: t('jobd_pcancel_moved_title'),
          message: t('jobd_pcancel_moved_msg'),
          icon: 'info',
        });
        return;
      }
    }

    // A refusal means the assignment/state we gated on is stale, so re-read the job.
    if (shouldResyncAfterProviderCancelFailure(outcome.kind)) {
      void refetchServerJob();
    }

    if (isProviderCancelNotAllowed(outcome.kind)) {
      showAlert({
        title: t('jobd_pcancel_notallowed_title'),
        message: providerCancelFailureMessage(outcome, t),
        icon: 'slash',
      });
      return;
    }

    // 422 / 403 / 404 / 5xx / network — the backend's own message wins when it sent
    // one (e.g. "you are not the assigned provider"), so it reads exactly as sent.
    showAlert({
      title: t('jobd_pcancel_err_title'),
      message: providerCancelFailureMessage(outcome, t),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobs_retry'), onPress: () => void doProviderCancel() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [numericId, providerCancelJob, applyServerJob, showAlert, t, router, refetchServerJob]);

  // Withdrawing notifies the client and may affect the account, so it is confirmed
  // first and can never fire twice (the button is disabled while in flight and the
  // hook rejects a second call).
  const confirmProviderCancel = useCallback(() => {
    if (providerCancelling) return;
    showAlert({
      title: t('jobd_pcancel_confirm_title'),
      message: t('jobd_pcancel_confirm_msg'),
      icon: 'alert-triangle',
      buttons: [
        { text: t('jobd_pcancel_confirm_cta'), onPress: () => void doProviderCancel() },
        { text: t('action_cancel'), style: 'cancel' },
      ],
    });
  }, [providerCancelling, showAlert, t, doProviderCancel]);

  // Remove Attachment — one row of the attachments list is deleted
  // (DELETE /api/v1/jobs/{job_id}/attachments/{attachment_id}).
  //
  // NO BODY COMES BACK: the success response is 204 No Content, so unlike every other
  // job action on this screen the server's answer cannot be adopted. Instead the
  // attachment is filtered out of the job held here BY ITS OWN ID — and only AFTER the
  // 204, never optimistically, so a failure leaves the list exactly as it was. The hook
  // invalidates the job list + detail caches, so the next read re-confirms against the
  // server and the local patch can never outlive a server that disagrees.
  //
  // The attachment id is each entry's own `id` from JobAttachmentResponse (not the job
  // id, not the array index), and it is only ever offered for an entry that is actually
  // present in the job we hold.
  const { removeAttachment, removingId } = useRemoveJobAttachment();

  const doRemoveAttachment = useCallback(
    async (attachmentId: number) => {
      if (numericId === null) return;
      const outcome = await removeAttachment(numericId, attachmentId);

      if (outcome.ok) {
        if (serverJob) applyServerJob(withoutAttachment(serverJob, attachmentId));
        showAlert({
          title: t('jobd_attach_rm_success_title'),
          message: t('jobd_attach_rm_success_msg'),
          icon: 'check-circle',
        });
        return;
      }

      if (outcome.kind === 'busy') return;
      if (isAttachmentUnauthorized(outcome.kind)) {
        router.replace('/(auth)/login' as any);
        return;
      }

      // 404 = the attachment is ALREADY GONE. That is not a failure, so local state is
      // synced and the user is told the truth instead of shown an error for something
      // that is already true.
      if (isAttachmentAlreadyGone(outcome.kind)) {
        if (serverJob) applyServerJob(withoutAttachment(serverJob, attachmentId));
        showAlert({
          title: t('jobd_attach_rm_gone_title'),
          message: t('jobd_attach_rm_gone_msg'),
          icon: 'info',
        });
        return;
      }

      // A lost response is NOT a blind retry: re-read the job and ask whether the
      // attachment is STILL there — gone means the delete landed, so nobody is asked to
      // remove it twice. Nothing is filtered out locally on a network failure alone.
      if (outcome.kind === 'network') {
        const refetched = await refetchServerJob();
        if (attachmentRemovedAfterResync(attachmentId, refetched)) {
          if (serverJob) applyServerJob(withoutAttachment(serverJob, attachmentId));
          showAlert({
            title: t('jobd_attach_rm_success_title'),
            message: t('jobd_attach_rm_success_msg'),
            icon: 'check-circle',
          });
          return;
        }
      }

      // A refusal means the state this row gated on is stale — re-read the job.
      if (shouldResyncAfterAttachmentFailure(outcome.kind)) {
        void refetchServerJob();
      }

      // 422 / 403 / 5xx / network — the backend's own message wins when it sent one, and
      // the retry re-fires the SAME removal (the row was never touched locally).
      showAlert({
        title: t('jobd_attach_rm_err_title'),
        message: removeAttachmentFailureMessage(outcome, t),
        icon: 'alert-triangle',
        buttons: [
          { text: t('jobs_retry'), onPress: () => void doRemoveAttachment(attachmentId) },
          { text: t('action_cancel'), style: 'cancel' },
        ],
      });
    },
    [numericId, removeAttachment, serverJob, applyServerJob, refetchServerJob, showAlert, t, router]
  );

  // Destructive and irreversible, so it is confirmed first — naming the file makes the
  // confirmation unambiguous — and it can never fire twice (the row is disabled while
  // that id is in flight and the hook refuses a second concurrent call).
  const confirmRemoveAttachment = useCallback(
    (attachmentId: number, label: string) => {
      if (removingId !== null) return;
      showAlert({
        title: t('jobd_attach_rm_confirm_title'),
        message: t('jobd_attach_rm_confirm_msg', { name: label }),
        icon: 'alert-triangle',
        buttons: [
          {
            text: t('jobd_attach_rm_confirm_cta'),
            onPress: () => void doRemoveAttachment(attachmentId),
          },
          { text: t('action_cancel'), style: 'cancel' },
        ],
      });
    },
    [removingId, showAlert, t, doRemoveAttachment]
  );

  // A STABLE expiry callback: CountdownTimer re-runs its effect whenever this
  // identity changes, so an inline arrow would reset the interval on every
  // render of this screen.
  const handleBiddingExpired = useCallback(() => {
    void refetchServerJob();
  }, [refetchServerJob]);

  /** Long descriptions collapse to four lines with a Read more toggle. */
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  // FIX (Job Details header): the hero is a dark surface that extends behind
  // the status bar, so its icons switch to light content while THIS screen is
  // focused — and back to the app default when it is left (the form screens
  // pushed on top get their normal status bar back).
  const [statusBarLight, setStatusBarLight] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setStatusBarLight(true);
      return () => setStatusBarLight(false);
    }, [])
  );

  /**
   * Item 3 — the Android hardware / gesture back follows the SAME rule as the
   * white button: go back when there is history, otherwise open the Jobs tab.
   * Without this, a job opened from a notification or straight after publish
   * (router.replace) left both back paths doing nothing.
   */
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (resolveBackAction(router.canGoBack()) === 'back') router.back();
      else router.replace('/(tabs)/jobs' as any);
      return true;
    });
    return () => subscription.remove();
  }, [router]);

  if (isServer) {
    // FIX (Job Details header): the plain white app bar was weak, so the top
    // of the screen is now a hero — the approved hero surface (c.heroCard:
    // the primary dark green in light theme, charcoal in dark) extends behind
    // the status bar with rounded bottom corners and carries the circular back
    // button, the job title in white bold (max 2 lines) and a 2-line
    // description preview (hidden when the description is empty, so the
    // layout stays tidy). Everything below continues from a short fade that
    // blends the hero into the screen background.
    const serverHeader = (title: string, subtitle: string | null = null) => (
      // FIX (Job Details header): a SIMPLE SOLID green header — the primary
      // green token (c.headerBg, the exact colour the Services/Jobs headers
      // use) with rounded bottom corners, extending behind the status bar. The
      // green-to-white fade and its interpolated gradient stops are gone
      // entirely: the transition read as a blue-ish band and made the screen
      // look dated.
      <View
        style={[
          styles.hero,
          { backgroundColor: c.headerBg, borderBottomColor: c.border },
        ]}
      >
        {/* FIX (back button): sit ~14dp BELOW the safe-area inset so the
            button no longer hugs the status bar — matching the position the
            other standard screens (e.g. Edit Job Address) use. */}
        <View style={{ height: insets.top + 14 }} />
        <View style={styles.heroBackRow}>
          <BackButton />
        </View>
        <Text style={[styles.heroTitle, { color: c.primaryForeground }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.heroSubtitle, { color: c.primaryForeground }]}
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    );

    if (detailStatus === 'idle' || detailStatus === 'loading') {
      return (
        <View style={[styles.root, { backgroundColor: 'transparent', paddingTop: insets.top }]}>
          <BrandedLoader size={44} />
        </View>
      );
    }

    // Everything that is not a renderable job lands here: 404 (gone), 403 (not
    // this account's job), 422 (rejected id), 401 (session over) and
    // network/5xx. None of them may produce a blank screen, so each gets
    // readable copy and a way back to the jobs list, plus a Retry button when
    // retrying could actually help.
    if (detailStatus !== 'ready' || !serverJob) {
      const gone = detailStatus === 'notfound' || detailStatus === 'forbidden';
      const retryable =
        detailStatus === 'error' || detailStatus === 'invalid' || detailStatus === 'unauthorized';
      const title =
        detailStatus === 'unauthorized'
          ? t('jobd_session_expired')
          : detailStatus === 'invalid'
            ? t('jobd_not_valid')
            : gone
              ? t('jobd_unavailable_title')
              : t('jobd_load_error');
      const message =
        detailStatus === 'unauthorized'
          ? t('jobd_session_msg')
          : detailStatus === 'invalid'
            ? serverMessage ?? t('jobd_not_valid')
            : gone
              ? serverMessage ?? t('jobd_unavailable_msg')
              : t('jobd_load_error_sub');
      return (
        // No paddingTop here: the hero itself owns the status-bar inset, so
        // the green surface stays FULL-BLEED (a root inset would leave a white
        // band above it on the error screen).
        <View style={[styles.root, { backgroundColor: 'transparent' }]}>
          {serverHeader(t('jobs_title'))}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <View
              style={[
                styles.noBidsCard,
                { backgroundColor: c.card, borderColor: c.border, marginTop: 0, width: '100%' },
              ]}
            >
              <Feather
                name={
                  gone ? 'slash' : detailStatus === 'unauthorized' ? 'lock' : 'alert-circle'
                }
                size={28}
                color={c.destructive}
              />
              <Text style={[styles.noBidsTitle, { color: c.text }]}>{title}</Text>
              <Text style={[styles.noBidsSub, { color: c.mutedForeground }]}>{message}</Text>
              <View style={[styles.noBidsActions, { marginTop: 12, flexDirection: 'column' }]}>
                {retryable ? (
                  <TouchableOpacity
                    style={[styles.restartBtnFull, { backgroundColor: c.primary }]}
                    onPress={retryServerJob}
                  >
                    <Text style={[styles.restartFullText, { color: c.primaryForeground }]}>
                      {t('jobs_retry')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={[
                    styles.restartBtnFull,
                    { backgroundColor: retryable ? c.muted : c.primary },
                  ]}
                  onPress={() => router.replace('/(tabs)/jobs' as any)}
                >
                  <Text
                    style={[
                      styles.restartFullText,
                      { color: retryable ? c.text : c.primaryForeground },
                    ]}
                  >
                    {t('jobd_back_to_jobs')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      );
    }

    // ── Everything below renders the LIVE response. No field is invented, and
    //    every nullable field is guarded before it is displayed. ──────────────
    // THE shared resolver, not the raw enum: the backend keeps `status: OPEN`
    // after the bidding window has ended (and logs no history entry), which is
    // exactly why the list said "Bidding closed" while this screen said
    // "Accepting Bids" for the same job. resolveJobStatus combines the status,
    // the deadline and the assigned provider into ONE display status.
    const resolvedStatus = resolveJobStatus(serverJob);
    const statusKey = resolvedStatus.labelKey;
    const hours = parseExpectedHours(serverJob.expected_hours);
    const scheduledAt = parseIsoDate(serverJob.scheduled_at);
    const createdOn = formatDate(serverJob.created_at);
    const assignedOn = formatDate(serverJob.assigned_at);
    const providerAssigned = isProviderAssigned(serverJob);
    // The assigned pilot's snapshot, when the client has just picked them on the
    // Bids screen (the bid card remembers it). There is NO public
    // provider-by-id endpoint, so after a cold start only the factual id is
    // available — never an invented name.
    const assignedProviderSummary =
      providerAssigned && serverJob.assigned_provider_id != null
        ? getRememberedProvider(serverJob.assigned_provider_id)
        : null;
    const assignedProviderLabel =
      providerAssigned && serverJob.assigned_provider_id != null
        ? assignedProviderSummary
          ? `${providerDisplayName(
              assignedProviderSummary.name,
              t('pilot_fallback_name')
            )}${
              typeof assignedProviderSummary.star_rating === 'number'
                ? ` · ${assignedProviderSummary.star_rating.toFixed(1)}`
                : ''
            }`
          : t('jobd_provider_n', { id: serverJob.assigned_provider_id })
        : null;
    const completedOn = isJobCompleted(serverJob) ? formatDate(serverJob.completed_at) : null;
    const cancelled = isJobCancelledStatus(serverJob);
    const cancelledOn = cancelled ? formatDateTime(serverJob.cancelled_at) : null;
    // Status badge colouring — the ONE shared tone rule from lib/jobList:
    // green for Accepting Bids / In Progress / Completed, neutral for Provider
    // Assigned and everything paused/declined/blocked, red for the three
    // cancelled variants (exactly the JobApiStatus enum, no guessing). The
    // screen maps the tone onto the theme tokens so dark theme stays
    // consistent below.
    const statusTone: JobStatusTone = resolvedStatus.tone;
    const statusBadge =
      statusTone === 'destructive'
        ? { bg: c.destructiveLight, fg: c.destructive }
        : statusTone === 'success'
          ? { bg: c.successLight, fg: c.success }
          : { bg: c.muted, fg: c.mutedForeground };
    // Countdown anchor from the resolver: once a provider is assigned (or the
    // window has ended) this is null, so the bidding timer disappears at once
    // on both sides instead of counting down a decision already made.
    const deadline = resolvedStatus.biddingOpen ? resolvedStatus.deadlineMs : null;
    // The stored "Preferred time:" line is DATA, not prose: it is removed from
    // the description and rendered as the task windows below.
    const description = stripScheduleBlock(sanitizeRichText(serverJob.description));
    const addr = serverJob.address ?? null;
    const milestones = [...(serverJob.milestones ?? [])].sort(
      (a, b) => a.sequence - b.sequence || a.id - b.id
    );
    // Each task's window, read from the stored line and matched by task number.
    const taskSegments = segmentsForTasks(
      parseScheduleSegments(serverJob.description),
      milestones.length
    );
    const scheduledLocal = localStartOf(serverJob.scheduled_at);
    const scheduledLabel = formatLocalDateTime(
      serverJob.scheduled_at,
      scheduleMonths,
      scheduleWeekdays,
      scheduleMeridiem
    );
    // FIX (Job Details summary): the old info block showed only Task 1's date
    // and hours. Multi-day jobs now show the task count and the total expected
    // hours; single-day jobs keep date + the full stored window + expected hours.
    const isMultiDay = serverJob.booking_type === 'MULTI_DAY' || milestones.length > 1;
    // The SUM of each task's real booked hours (slots first, not the leftover
    // per-slot `expected_hours`): 3 + 9 + 15 + 15 = 42, never 4 × 3 = 12.
    const totalHours = totalTaskHours(milestones);
    const taskWindows = jobTaskWindows(serverJob);
    const singleDayWindow = (() => {
      const local = scheduledLocal;
      const segment = taskSegments[0] ?? null;
      if (segment && local) {
        return formatWindowLabel(
          clockOf(segment.startMinutes),
          segment.endMinutes !== null ? clockOf(segment.endMinutes) : local.clock,
          scheduleMeridiem
        );
      }
      return local ? formatTimeLabel(local.clock, scheduleMeridiem) : '';
    })();
    const singleDateLine = scheduledLocal
      ? [
          formatDayLabel(scheduledLocal.day, scheduleMonths, scheduleWeekdays),
          singleDayWindow,
        ]
          .filter((part) => part.length > 0)
          .join(' · ')
      : '';
    const history = [...(serverJob.status_history ?? [])].sort(
      (a, b) =>
        (parseIsoDate(a.created_at)?.getTime() ?? 0) -
          (parseIsoDate(b.created_at)?.getTime() ?? 0) || a.id - b.id
    );
    const attachments = [...(serverJob.attachments ?? [])].sort(
      (a, b) => a.position - b.position || a.id - b.id
    );
    // FIX (Job Details info): the tile grid's contents — the SAME values the
    // old icon lines showed (status, type, schedule, tasks, hours, created,
    // provider, completed), each under a small muted heading. An odd tile
    // count stretches the LAST tile to full width (no orphan half-tile).
    const infoValueStyle = [styles.infoValue, { color: c.text }];
    const infoTiles: { key: string; heading: string; value: React.ReactNode }[] = [
      {
        key: 'status',
        heading: t('jobd_status_title'),
        value: (
          <View
            style={[
              styles.sortChip,
              {
                backgroundColor: statusBadge.bg,
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 4,
              },
            ]}
          >
            <View style={[styles.statusDot, { backgroundColor: statusBadge.fg }]} />
            <Text
              style={[
                styles.sortChipText,
                { color: statusBadge.fg, fontFamily: 'Manrope_600SemiBold' },
              ]}
            >
              {statusKey ? t(statusKey) : serverJob.status}
            </Text>
          </View>
        ),
      },
      {
        key: 'type',
        heading: t('jobd_tile_type'),
        value: (
          <View style={{ gap: 4 }}>
            {/* An URGENT job's type chip wears the web-matched amber tokens
                (urgentBg/urgentText/urgentBorder); a REGULAR one keeps the
                plain value text. The booking type is unchanged. */}
            {serverJob.request_type === 'URGENT' ? (
              <View
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: c.urgentBg,
                    borderColor: c.urgentBorder,
                    borderWidth: 1,
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                  },
                ]}
              >
                <Feather name="zap" size={11} color={c.urgentText} />
                <Text style={[styles.sortChipText, { color: c.urgentText }]}>
                  {t('jobs_urgent')}
                </Text>
              </View>
            ) : (
              <Text style={infoValueStyle} numberOfLines={1}>
                {t('jobs_regular')}
              </Text>
            )}
            <Text style={[styles.infoHeading, { color: c.mutedForeground }]} numberOfLines={2}>
              {t(serverJob.booking_type === 'MULTI_DAY' ? 'booking_multi_day' : 'booking_one_time')}
            </Text>
          </View>
        ),
      },
    ];
    if (!isMultiDay && scheduledAt) {
      const scheduledValue = scheduledLocal
        ? singleDateLine
        : scheduledLabel || formatDateTime(serverJob.scheduled_at);
      infoTiles.push({
        key: 'scheduled',
        heading: t('jobd_tile_scheduled'),
        value: <Text style={infoValueStyle}>{scheduledValue}</Text>,
      });
    }
    infoTiles.push({
      key: 'tasks',
      heading: t('jobd_milestones'),
      value: <Text style={infoValueStyle}>{String(milestones.length)}</Text>,
    });
    const hoursValue =
      isMultiDay && totalHours !== null && totalHours > 0 ? totalHours : isMultiDay ? null : hours;
    if (hoursValue !== null) {
      infoTiles.push({
        key: 'hours',
        heading: isMultiDay ? t('jobd_tile_total_hours') : t('jobd_tile_hours'),
        value: (
          <Text style={infoValueStyle}>
            {hoursValue === 1
              ? t('post_hours_value', { n: hoursValue })
              : t('post_hours_value_plural', { n: hoursValue })}
          </Text>
        ),
      });
    }
    if (createdOn) {
      infoTiles.push({
        key: 'created',
        heading: t('jobd_tile_created'),
        value: <Text style={infoValueStyle}>{createdOn}</Text>,
      });
    }
    if (perms.isProviderViewer) {
      // ── PILOT VIEW ──────────────────────────────────────────────────────
      // The pilot sees Distance from you + who the client is, where the owner
      // sees Provider. Both come from data that already exists: the job
      // address's stored pin and this user's own saved address. If either pin
      // is missing the tile is HIDDEN rather than showing a made-up 0 km.
      const jobPoint = addr
        ? existingCoordinates({ latitude: addr.latitude, longitude: addr.longitude })
        : null;
      const myPoint = existingCoordinates(user?.address ?? null);
      // Show distance from route params (carried from nearby-jobs feed) first,
      // otherwise hide the tile (JobResponse has no distance_km; no client-side computation).
      const rawRouteDistance = (route?.params as { distance?: unknown } | undefined)?.distance;
      const routeDistance =
        typeof rawRouteDistance === 'number' && Number.isFinite(rawRouteDistance)
          ? rawRouteDistance
          : typeof rawRouteDistance === 'string' && rawRouteDistance.trim() !== '' && Number.isFinite(Number(rawRouteDistance))
          ? Number(rawRouteDistance)
          : undefined;
      if (routeDistance !== undefined) {
        infoTiles.push({
          key: 'distance',
          heading: t('jobd_tile_distance'),
          value: (
            <Text style={infoValueStyle}>
              {formatDistance(routeDistance, language)}
            </Text>
          ),
        });
      } else if (jobPoint && myPoint) {
        // Show the route distance only if it came from params; otherwise hide
        // rather than computing client-side (Part 6: no device-computed distance).
        infoTiles.push({
          key: 'distance',
          heading: t('jobd_tile_distance'),
          value: (
            <Text style={infoValueStyle}>
              &nbsp;
            </Text>
          ),
        });
      }
      // JobResponse carries client_id but NO client snapshot (and there is no
      // public client-profile endpoint — see the delivery report). The id is
      // factual and translated; nothing else is invented.
      infoTiles.push({
        key: 'client',
        heading: t('jobd_tile_client'),
        value: <Text style={infoValueStyle}>{t('jobd_client_n', { id: serverJob.client_id })}</Text>,
      });
      if (providerAssigned && serverJob.assigned_provider_id != null) {
        infoTiles.push({
          key: 'provider',
          heading: t('jobd_tile_provider'),
          value: (
            <Text style={infoValueStyle}>{assignedProviderLabel}</Text>
          ),
        });
      }
    } else {
      infoTiles.push({
        key: 'provider',
        heading: t('jobd_tile_provider'),
        value: (
          <Text style={infoValueStyle}>
            {providerAssigned && assignedProviderLabel != null
              ? assignedProviderLabel +
                (assignedOn ? ` · ${t('jobd_assigned_on', { date: assignedOn })}` : '')
              : t('jobd_not_assigned')}
          </Text>
        ),
      });
    }
    if (completedOn) {
      infoTiles.push({
        key: 'completed',
        heading: t('jobd_tile_completed'),
        value: <Text style={infoValueStyle}>{completedOn}</Text>,
      });
    }

    // Visibility comes from the BACKEND's permission flags only. The one extra
    // condition on each convert action is direction: "Convert to Regular" is never
    // offered on a job that is already regular, and "Convert to Urgent" never on one
    // that is already urgent — the flags themselves still decide whether each
    // transition is allowed at all.
    // NOTHING owner-only renders unless the viewer IS the owner. The backend
    // flags are still consulted per action, but never alone — that is exactly
    // how a pilot ended up with Edit / Restart / Convert on someone else's job.
    const actions = perms.isOwner
      ? visibleJobActions(serverJob).filter((action) => {
          if (action === 'convertToRegular') return canConvertJobToRegular(serverJob) && perms.canConvertToRegular;
          if (action === 'convertToUrgent') return canConvertJobToUrgent(serverJob) && perms.canConvertToUrgent;
          // This branch is owner-only, so the CLIENT cancel route applies even
          // when the role switch is on PILOT: ownership, not the switch, decides.
          if (action === 'cancel') return canClientCancelJob(serverJob, 'CLIENT') && perms.canCancelJob;
          if (action === 'edit') return perms.canEditJob;
          if (action === 'restartTimer') return perms.canRestartTimer;
          return false;
        })
      : [];
    // JOB FEEDBACK entry. One route (/feedback/{context}) renders all seven
    // contexts; here only the ones a finished job earns are offered, and the
    // context comes from the viewer's side of the job — never from the role
    // switch alone. A pilot looking at someone else's job gets no button.
    // MILESTONE_DENIAL / DISPUTE_* have no entry point in this app yet (there is
    // no Task approval screen), so only their routes exist for now.
    const feedbackContext: 'CLIENT_CANCELLATION' | 'PROVIDER_CANCELLATION' | null =
      serverJob.status === 'CANCELLED' || serverJob.status === 'CANCELLED_BY_CLIENT'
          ? perms.isOwner
            ? 'CLIENT_CANCELLATION'
            : null
          : serverJob.status === 'CANCELLED_BY_PROVIDER'
            ? perms.isProviderViewer
              ? 'PROVIDER_CANCELLATION'
              : perms.isOwner
                ? 'CLIENT_CANCELLATION'
                : null
            : null;
    /* REVIEW ENTRY (both roles). POST /api/v1/jobs/{job_id}/reviews only
       accepts a CLOSED job, so the button appears from that status on and the
       SERVER decides everything else (closed at all, 7-day window, both sides).
       The review screen's job card is filled from data THIS screen already has:
       the title, the completion date and — for the client — the assigned pilot.
       TODO(job-reviews): a "Review submitted" state cannot be derived yet, because
       JobResponse carries no review fields and GET /jobs/{job_id}/reviews is still
       an unwired stub. Until then the button stays and a second review is rejected
       by the backend (409/400), which the form reports as "You already reviewed
       this job".
       TODO(job-reviews): display names/avatars of both parties are not on
       JobResponse either, so the client sees the provider id and the pilot sees no
       counterpart row at all — no profile fetch was added for it. */
    const reviewContext: 'CLIENT_REVIEW' | 'PROVIDER_REVIEW' | null =
      serverJob.status === 'CLOSED'
        ? perms.isOwner
          ? 'CLIENT_REVIEW'
          : perms.isProviderViewer
            ? 'PROVIDER_REVIEW'
            : null
        : null;
    const reviewRoute = (context: 'CLIENT_REVIEW' | 'PROVIDER_REVIEW') => {
      const params = [
        `jobId=${serverJob.id}`,
        `role=${context === 'CLIENT_REVIEW' ? 'CLIENT' : 'PROVIDER'}`,
      ];
      if (serverJob.title) params.push(`jobTitle=${encodeURIComponent(serverJob.title)}`);
      if (completedOn) params.push(`jobDate=${encodeURIComponent(completedOn)}`);
      if (context === 'CLIENT_REVIEW' && typeof serverJob.assigned_provider_id === 'number') {
        params.push(
          `counterpart=${encodeURIComponent(
            t('jobd_provider_n', { id: serverJob.assigned_provider_id })
          )}`
        );
      }
      return `/feedback/${context}?${params.join('&')}`;
    };
    const actionIcon: Record<JobActionId, keyof typeof Feather.glyphMap> = {
      edit: 'edit-2',
      cancel: 'x-circle',
      restartTimer: 'refresh-cw',
      convertToRegular: 'clock',
      convertToUrgent: 'zap',
    };
    // FIX (stale address): the job's address card is composed from the job
    // address's CURRENT fields by the shared formatter — the legacy
    // `formatted_address` string is only a last resort, never the first choice.
    const jobAddressLine = addr ? formatAddressLine(addr) : '';
    const addressLine = jobAddressLine.length > 0 ? jobAddressLine : null;
    // latitude/longitude exist on the payload, but this screen has no map, so
    // they are deliberately not rendered — no fake map and no placeholder pin.

    const runAction = (action: JobActionId) => {
      // HANDLER GUARD, not just the button: a stale render (or a route opened
      // directly) must never fire an owner request as a pilot.
      if (!perms.isOwner) return;
      // Edit is wired: the button only appears when the backend's is_editable is
      // true, and the edit screen re-checks that flag before rendering a form.
      if (action === 'edit') {
        confirmRepost(serverJob, () => router.push(`/job/${serverJob.id}/edit` as any));
        return;
      }
      // Restart Timer is wired: it is offered only while the backend's
      // can_restart_timer is true, confirms first, and adopts the job returned by
      // the endpoint (new deadline).
      if (action === 'restartTimer') {
        confirmRestartTimer();
        return;
      }
      // Convert to Regular is wired: offered only while the backend's
      // can_convert_to_regular is true (and the job is still urgent), confirms,
      // and adopts the whole job returned by the endpoint.
      if (action === 'convertToRegular') {
        confirmConvertToRegular();
        return;
      }
      // Convert to Urgent is wired the same way in the other direction: offered only
      // while the backend's can_convert_to_urgent is true (and the job is still
      // regular), confirms, and adopts the whole job returned by the endpoint.
      if (action === 'convertToUrgent') {
        confirmConvertToUrgent();
        return;
      }
      // Cancel is wired: it only appears while the backend's is_cancellable is true,
      // and it opens its own screen because POST /api/v1/jobs/{job_id}/cancel REQUIRES
      // a 3–255 character reason (schema JobCancelRequest) — a form this screen has no
      // room for. That screen adopts the returned job, so the Cancellation section
      // below (reason, notes, cancelled_at and the fee flag) comes straight from the
      // response.
      if (action === 'cancel') {
        router.push(`/job/${serverJob.id}/cancel` as any);
        return;
      }
      showAlert({
        title: t(JOB_ACTION_LABEL_KEY[action]),
        message: t('jobd_action_soon'),
        icon: 'tool',
      });
    };

    return (
      <View style={[styles.root, { backgroundColor: 'transparent' }]}>
        <StatusBar style={statusBarLight ? 'light' : 'auto'} />
        {serverHeader(serverJob.title, description)}

        <ScrollView
          contentContainerStyle={{
            padding: 20,
            // FIX (no white gap): the first section starts right below the
            // rounded header — 16dp of breathing room, the same horizontal
            // padding as the rest of the content.
            paddingTop: 16,
            paddingBottom: insets.bottom + 20,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* A paused job has no connected resume endpoint yet, so say so plainly
              instead of leaving the client on a dead end. The paused state comes from
              the backend's own status (PAUSED_BY_CLIENT / PAUSED_BY_PROVIDER) — never a
              hardcoded string. */}
          {isJobPausedStatus(serverJob) ? (
            <View
              style={[
                styles.noBidsCard,
                {
                  backgroundColor: c.card,
                  borderColor: c.border,
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 8,
                  marginTop: 0,
                  marginBottom: 14,
                },
              ]}
            >
              <Feather name="pause-circle" size={18} color={c.mutedForeground} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>
                  {t('jobd_paused_notice_title')}
                </Text>
                <Text style={[styles.bodyLine, { color: c.mutedForeground }]}>
                  {t('jobd_paused_notice_msg')}
                </Text>
              </View>
            </View>
          ) : null}

          {/* FIX (Job Details info): the standalone Status heading, the chip
              rows and the icon text lines below are replaced by ONE compact
              tile grid — a muted heading above a bold value per piece, two
              columns, and the last tile stretched full width when the count
              is odd. Every VALUE is exactly what the old lines showed; only
              the layout changed. The grid starts right after the fade (the
              root has no extra top padding), so there is no white gap. */}
          <View style={[styles.infoGrid, { marginTop: isJobPausedStatus(serverJob) ? 14 : 0 }]}>
            {/* FIX (alignment): rows of two flex:1 tiles — the same fixed 10dp
                gap as the buttons below, and no percentage widths, so the left
                and right edges of the tiles line up exactly with the buttons
                and the cards. An odd last tile is a row of its own, which the
                single flex:1 makes full width. */}
            {chunkPairs(infoTiles).map((row, rowIndex) => (
              <View key={`row-${rowIndex}`} style={styles.infoRow}>
                {row.map((tile) => (
                  <View
                    key={tile.key}
                    style={[
                      styles.infoTile,
                      { backgroundColor: c.card, borderColor: c.border },
                    ]}
                  >
                    <Text style={[styles.infoHeading, { color: c.mutedForeground }]}>
                      {tile.heading}
                    </Text>
                    {tile.value}
                  </View>
                ))}
              </View>
            ))}
          </View>

          {/* Item 12 — the client's public card, ONLY for a pilot, and ONLY when
              GET /jobs/{id}/client-profile really answered (the component itself
              renders nothing on 404/403). */}
          {perms.isProviderViewer ? (
            <ClientProfileCard jobId={serverJob.id ?? null} style={{ marginTop: 14 }} />
          ) : null}

          {/* DRAFT-only: publishing a job that is already out there makes no
              sense, and the endpoint is only for turning a draft into a live,
              bidding job. Hidden entirely for every other status. */}
          {perms.isOwner && isDraftJob(serverJob) ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.primary },
                publishing && styles.publishBtnBusy,
              ]}
              onPress={ownerOnly(confirmPublish)}
              disabled={publishing}
              activeOpacity={0.85}
            >
              {publishing ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Feather name="radio" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {publishing ? t('pub_publishing') : t('pub_btn')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Rendered only when the backend says bidding is open AND a usable
              deadline exists; `endsAt` is the absolute deadline, so the timer
              stays correct across a suspend. Reaching zero refetches the job so
              the status and flags come from the backend, not from a guess. */}
          {deadline !== null ? (
            <View style={{ marginTop: 14 }}>
              <CountdownTimer
                endsAt={deadline}
                urgency={serverJob.is_urgent ? 'urgent' : 'regular'}
                onExpire={handleBiddingExpired}
              />
            </View>
          ) : null}

          {/* View bids — the CLIENT's way into the Bids screen, which lists this
              job's incoming offers (GET /api/v1/jobs/{job_id}/bids). Gated by
              the CLIENT role and by the job having left DRAFT: a draft has no
              bidding window and cannot receive bids. Nothing about the offers
              is assumed here — that screen reads them itself. */}
          {perms.canViewBids ? (
            <TouchableOpacity
              style={[styles.publishBtn, { backgroundColor: c.primary, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/bids` as any)}
              activeOpacity={0.85}
            >
              <Feather name="users" size={15} color={c.primaryForeground} />
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {t('cbids_view_bids')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Place a Bid — the PROVIDER's way into the Submit Bid screen. Gated
              by lib/bid.canProviderSubmitBid,
              which needs the active PROVIDER role, a window the backend still
              reports open, and no assigned provider yet. The button is deliberately
              STATE-AGNOSTIC about whether this provider already bid: that answer
              only exists at /bids/mine, which the bid screen itself reads, so
              tapping it either shows the form or that provider's own bid summary. */}
          {perms.canPlaceBid && resolvedStatus.biddingOpen ? (
            <TouchableOpacity
              style={[styles.publishBtn, { backgroundColor: c.primary, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/bid` as any)}
              activeOpacity={0.85}
            >
              <Feather name="send" size={15} color={c.primaryForeground} />
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {t('jobd_bid_action_place')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* View your bid — the SAME screen in PROVIDER mode, once "Place a Bid"
              no longer applies (the window closed, or someone was picked). This
              is what keeps a submitted bid reachable for its whole life: the
              status it ends in (accepted, rejected, withdrawn, expired) arrives
              AFTER the window shuts, so without this route the provider could
              never see it. Nothing about "do I have a bid" is assumed here —
              that answer only exists at /bids/mine, which the screen itself
              reads, so this opens either the submitted bid or the closed state.
              CLIENT mode is untouched: the client's way in is "View bids" above. */}
          {perms.canViewOwnBid ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.card, borderColor: c.border, borderWidth: 1, marginTop: 14 },
              ]}
              onPress={() => router.push(`/job/${serverJob.id}/bid` as any)}
              activeOpacity={0.85}
            >
              <Feather name="eye" size={15} color={c.text} />
              <Text style={[styles.publishText, { color: c.text }]}>
                {t('jobd_bid_action_view')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Assign Provider. There is NO backend flag for assignment (JobResponse
              has none), so the gate is derived conservatively: the job must still be
              open for assignment (bidding open, not cancelled/completed) and not
              already assigned — see lib/jobAssign. It also needs a real provider id,
              which only the offers list can supply, so no button renders without one. */}
          {perms.isOwner && canAssignProvider(serverJob) && isValidProviderId(providerId) ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.primary, marginTop: 14 },
                assigning && styles.publishBtnBusy,
              ]}
              onPress={confirmAssignProvider}
              disabled={assigning}
              activeOpacity={0.85}
            >
              {assigning ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Feather name="user-plus" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {assigning
                  ? t('jobd_assign_busy')
                  : t('jobd_assign_provider', { id: providerId })}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* The invoice breakdown, from the backend's OWN figures
              (GET /api/v1/jobs/{job_id}/invoice): net, VAT rate and amount, platform
              fee, total and amount paid. Nothing is recomputed from a local VAT rate,
              and the card is absent while the backend has no invoice for this job. */}
          {perms.isOwner && numericId !== null ? <InvoiceBreakdown jobId={numericId} /> : null}

          {/* The REAL plan eligibility for this job's invoice (GET
              /api/v1/jobs/{job_id}/payment-options), READ-ONLY: which of Pay Now /
              Pay Later / Instalments the client may use, with the server's own
              reason when one is not available. No button and no pay action —
              PAYMENT_UI_ENABLED stays false, and the card is absent while the
              endpoint is unavailable. */}
          {perms.isOwner && numericId !== null ? (
            <PaymentOptionsReadOnly jobId={numericId} />
          ) : null}

          {/* Confirm Payment. There is NO can_confirm_payment flag on JobResponse,
              so the gate is the backend's own status: only a job sitting in
              PAYMENT_PENDING is payable (lib/jobPayment). It enables/disables itself
              from the response — nothing about the post-payment status is assumed. */}
          {perms.isOwner && canConfirmPayment(serverJob) ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.primary, marginTop: 14 },
                confirming && styles.publishBtnBusy,
              ]}
              onPress={confirmConfirmPayment}
              disabled={confirming}
              activeOpacity={0.85}
            >
              {confirming ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Feather name="credit-card" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {confirming ? t('jobd_pay_busy') : t('jobd_pay_confirm_payment')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Start Job — the PROVIDER's action on a job that already has a provider
              and is sitting in PROVIDER_ASSIGNED (payment settled, work not begun).
              There is no can_start_job flag, so the gate is the backend's own status
              plus the role; it disappears by itself once the response moves the job
              on, because nothing about the new status is assumed. */}
          {perms.isProviderViewer && canStartJob(serverJob, activeRole) ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.primary, marginTop: 14 },
                starting && styles.publishBtnBusy,
              ]}
              onPress={confirmStartJob}
              disabled={starting}
              activeOpacity={0.85}
            >
              {starting ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Feather name="play" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {starting ? t('jobd_start_busy') : t('jobd_start_job')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Complete Job — the PROVIDER's action on a job that is IN_PROGRESS (it was
              started and is not finished). There is no can_complete_job flag, so the
              gate is the backend's own status plus the role; once the response marks
              the job done, the returned flags/status remove it together with Start,
              Convert and Cancel. */}
          {perms.isProviderViewer && canCompleteJob(serverJob, activeRole) ? (
            <TouchableOpacity
              style={[
                styles.publishBtn,
                { backgroundColor: c.primary, marginTop: 14 },
                completing && styles.publishBtnBusy,
              ]}
              onPress={confirmCompleteJob}
              disabled={completing}
              activeOpacity={0.85}
            >
              {completing ? (
                <ActivityIndicator size="small" color={c.primaryForeground} />
              ) : (
                <Feather name="check-circle" size={15} color={c.primaryForeground} />
              )}
              <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                {completing ? t('jobd_complete_busy') : t('jobd_complete_job')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Pause Job — the CLIENT's action on a job that is under way
              (POST /api/v1/jobs/{job_id}/pause-by-client, Swagger "Pause By Client").
              It REQUIRES a free-text `details` body, so it opens its own form screen
              (like the cancel/decline forms). Offered only for the client side, and only
              while the job is IN_PROGRESS; it disappears by itself once the response
              moves the job to the paused status — nothing about that status is assumed,
              and no Resume action is built here. */}
          {perms.isOwner && canPauseJob(serverJob, 'CLIENT') ? (
            <TouchableOpacity
              style={[styles.restartBtn, { borderColor: c.primary, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/pause` as any)}
              activeOpacity={0.85}
            >
              <Feather name="pause-circle" size={15} color={c.primary} />
              <Text style={[styles.restartText, { color: c.primary }]}>
                {t('jobd_pause_action')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Pause Job (provider) — the PROVIDER putting a job they are working on on hold
              (POST /api/v1/jobs/{job_id}/pause-by-provider, Swagger "Pause By Provider").
              Same shape and window as the client's pause above, but role-gated to the
              provider side, so exactly one of the two pause buttons can ever show. It
              REQUIRES a free-text `details` body, hence its own form screen. */}
          {perms.isProviderViewer && canProviderPauseJob(serverJob, activeRole) ? (
            <TouchableOpacity
              style={[styles.restartBtn, { borderColor: c.primary, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/provider-pause` as any)}
              activeOpacity={0.85}
            >
              <Feather name="pause-circle" size={15} color={c.primary} />
              <Text style={[styles.restartText, { color: c.primary }]}>
                {t('jobd_ppause_action')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Decline By Provider — the PROVIDER's rejection of a job it was assigned but
              had NOT started (POST /api/v1/jobs/{job_id}/decline-by-provider, Swagger
              "Decline By Provider"). It REQUIRES a free-text `details` body, so it opens
              its own form screen (like the client's cancel). It is offered only in the
              PROVIDER_ASSIGNED window — the sibling provider-cancel action owns
              IN_PROGRESS — so the two can never appear together. */}
          {perms.isProviderViewer && canDeclineJob(serverJob, activeRole) ? (
            <TouchableOpacity
              style={[styles.restartBtn, { borderColor: c.destructive, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/decline` as any)}
              activeOpacity={0.85}
            >
              <Feather name="x-octagon" size={15} color={c.destructive} />
              <Text style={[styles.restartText, { color: c.destructive }]}>
                {t('jobd_decline_action')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Provider Cancel After Acceptance — the PROVIDER's withdrawal from a job the
              client already assigned to them (POST /api/v1/jobs/{job_id}/provider-cancel,
              Swagger "Provider Cancel After Acceptance"). It sends NO body and returns
              the WRAPPED { message, job } envelope, so the returned job is adopted whole
              and the backend's own message is the toast. Offered only for the provider
              role on a job that still has a provider assigned and is not finished; it
              disappears by itself once the response clears the assignment or cancels the
              job, because nothing about the resulting state is assumed. */}
          {perms.isProviderViewer && canProviderCancelJob(serverJob, activeRole) ? (
            <TouchableOpacity
              style={[
                styles.restartBtn,
                { borderColor: c.destructive, marginTop: 14 },
                providerCancelling && styles.publishBtnBusy,
              ]}
              onPress={confirmProviderCancel}
              disabled={providerCancelling}
              activeOpacity={0.85}
            >
              {providerCancelling ? (
                <ActivityIndicator size="small" color={c.destructive} />
              ) : (
                <Feather name="x-circle" size={15} color={c.destructive} />
              )}
              <Text style={[styles.restartText, { color: c.destructive }]}>
                {providerCancelling ? t('jobd_pcancel_busy') : t('jobd_pcancel_action')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Report Blocker — the ONE job action the API does NOT split per role:
              either party to an active job describes what is stopping it from going
              ahead (POST /api/v1/jobs/{job_id}/blocker, Swagger "Report Blocker", body
              JobDetailsRequest {details}). There is deliberately NO role check here, so
              this button is offered to the client and the provider alike — the backend
              authorises the real party. It REQUIRES a free-text `details` body, so it
              opens its own form screen (the blocker route). Offered only while the job is
              in an active window (PROVIDER_ASSIGNED / IN_PROGRESS with a real assigned
              provider) and not already blocked/cancelled/completed, so it disappears by
              itself once the response moves the job on — nothing about that resulting
              state is assumed, and no "view blockers" list is invented (the API has no
              blockers collection endpoint). */}
          {(perms.isOwner || perms.isProviderViewer) && canReportBlocker(serverJob) ? (
            <TouchableOpacity
              style={[styles.restartBtn, { borderColor: c.primary, marginTop: 14 }]}
              onPress={() => router.push(`/job/${serverJob.id}/blocker` as any)}
              activeOpacity={0.85}
            >
              <Feather name="alert-octagon" size={15} color={c.primary} />
              <Text style={[styles.restartText, { color: c.primary }]}>
                {t('jobd_blocker_action')}
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* FIX: the "Add Attachment" entry point is removed from THIS job
              details screen only. The upload screen (/job/{id}/attachment) and
              the Post a Job flow keep their attach capability untouched. */}

          {/* REVIEWS (both roles, CLOSED jobs only). The card reads the job
              review state itself — button, "Review submitted", expired or
              unavailable — and links to the dedicated reviews screen. */}
          {reviewContext ? (
            <View style={{ marginTop: 14 }}>
              <JobReviewsCard
                jobId={serverJob.id}
                viewerSide={reviewContext === 'CLIENT_REVIEW' ? 'CLIENT' : 'PROVIDER'}
                optionLookup={reviewOptionLabels.labels}
                onRate={() => router.push(reviewRoute(reviewContext) as any)}
                onViewReviews={() =>
                  router.push(
                    `/job/${serverJob.id}/reviews?role=${
                      reviewContext === 'CLIENT_REVIEW' ? 'CLIENT' : 'PROVIDER'
                    }` as any
                  )
                }
              />
            </View>
          ) : null}

          {/* Hidden while the cancellation-feedback create API is a stub: the
              form would open but could never submit. See lib/feedback. */}
          {FEEDBACK_DISPUTE_CREATE_ENABLED && feedbackContext ? (
            <TouchableOpacity
              style={[styles.restartBtn, { borderColor: c.primary, marginTop: 14 }]}
              onPress={() =>
                router.push(
                  `/feedback/${feedbackContext}?jobId=${serverJob.id}&role=${
                    feedbackContext === 'CLIENT_CANCELLATION' ? 'CLIENT' : 'PROVIDER'
                  }` as any
                )
              }
              activeOpacity={0.85}
            >
              <Feather name="star" size={15} color={c.primary} />
              <Text style={[styles.restartText, { color: c.primary }]}>{t('fb_entry_review')}</Text>
            </TouchableOpacity>
          ) : null}
          {/* Which actions exist is decided by is_editable / is_cancellable /
              can_restart_timer / can_convert_to_regular / can_convert_to_urgent
              exactly as returned — never re-derived from status or dates. */}
          {actions.length > 0 ? (
            <View style={{ marginTop: 14, gap: 8 }}>
              {/* FIX (layout): Edit / Restart Timer / Convert … render as a 2-column
                  grid of equal secondary buttons; "Cancel Job" is pulled out to the
                  end as the single full-width destructive outline. Show/hide
                  conditions and routes are unchanged. */}
              {chunkPairs(actions.filter((action) => action !== 'cancel')).map((row, rowIndex) => (
                <View key={`actions-${rowIndex}`} style={styles.actionRow}>
                  {row.map((action) => {
                  // FIX (alignment): every secondary button is flex:1 inside a
                  // fixed 8dp-gap row, so a two-button row fills the SAME content
                  // width as the full-width buttons (percentage widths + margins
                  // used to stop a few dp short on the right).
                  const tint = c.text;
                  // Disabled for the duration of the call so a double tap cannot fire
                  // the same state-changing action twice (each hook rejects a second
                  // call regardless).
                  const busy =
                    (action === 'restartTimer' && restarting) ||
                    (action === 'convertToRegular' && converting) ||
                    (action === 'convertToUrgent' && convertingToUrgent);
                  const busyLabel =
                    action === 'restartTimer'
                      ? 'jobd_restart_busy'
                      : action === 'convertToUrgent'
                        ? 'jobd_urgent_busy'
                        : 'jobd_convert_busy';
                  return (
                    <TouchableOpacity
                      key={action}
                      style={[
                        styles.restartBtn,
                        styles.actionBtnFlex,
                        { borderColor: c.border, marginTop: 0 },
                      ]}
                      onPress={() => runAction(action)}
                      disabled={busy}
                      activeOpacity={0.85}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color={tint} />
                      ) : (
                        <Feather name={actionIcon[action]} size={14} color={tint} />
                      )}
                      <Text
                        style={[styles.restartText, { color: tint }]}
                        numberOfLines={1}
                      >
                        {busy ? t(busyLabel) : t(JOB_ACTION_LABEL_KEY[action])}
                      </Text>
                    </TouchableOpacity>
                  );
                  })}
                </View>
              ))}
              {actions.includes('cancel') ? (
                <TouchableOpacity
                  style={[
                    styles.restartBtn,
                    { borderColor: c.destructive, width: '100%', marginTop: 8 },
                  ]}
                  onPress={() => runAction('cancel')}
                  activeOpacity={0.85}
                >
                  <Feather name={actionIcon.cancel} size={14} color={c.destructive} />
                  <Text style={[styles.restartText, { color: c.destructive }]}>
                    {t(JOB_ACTION_LABEL_KEY.cancel)}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}


          {description ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_description')}</Text>
              </View>
              <Text
                style={[styles.bodyLine, { color: c.text }]}
                numberOfLines={descriptionExpanded ? undefined : 4}
              >
                {description}
              </Text>
              {description.length > 220 ? (
                <TouchableOpacity
                  onPress={() => setDescriptionExpanded((prev) => !prev)}
                  accessibilityRole="button"
                  style={{ paddingVertical: 6, alignSelf: 'flex-start' }}
                >
                  <Text style={[styles.bodyLine, { color: c.primary, fontFamily: 'Manrope_600SemiBold' }]}>
                    {descriptionExpanded ? t('jobd_read_less') : t('jobd_read_more')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}

          {addressLine ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_address')}</Text>
              </View>
              <View
                style={[
                  styles.noBidsCard,
                  { backgroundColor: c.card, borderColor: c.border, alignItems: 'flex-start', marginTop: 0 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, width: '100%' }}>
                  <Feather name="map-pin" size={14} color={c.mutedForeground} />
                  <Text style={[styles.bodyLine, { color: c.text, flex: 1 }]}>{addressLine}</Text>
                </View>
                {addr?.landmark ? (
                  <Text style={[styles.metaLine, { color: c.mutedForeground }]}>{addr.landmark}</Text>
                ) : null}
                {/* Update Job Address (PATCH) is EDIT-ONLY: shown when the job
                    already carries an address and is still editable. */}
                {perms.canEditAddress && canUpdateJobAddress(serverJob) ? (
                  <TouchableOpacity
                    style={[styles.publishBtn, { backgroundColor: c.primary, alignSelf: 'stretch' }]}
                    onPress={() => confirmRepost(serverJob, () => router.push(`/job/${serverJob.id}/edit-address` as any))}
                    activeOpacity={0.85}
                  >
                    <Feather name="edit-2" size={15} color={c.primaryForeground} />
                    <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                      {t('jobaddr_update_title')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </>
          ) : (
            <>
              {/* No address on the job. Add address is CREATE-ONLY, so it is
                  offered only while the job is still editable — an existing
                  address is changed through Update Job Address instead. */}
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_address')}</Text>
              </View>
              <View
                style={[
                  styles.noBidsCard,
                  { backgroundColor: c.card, borderColor: c.border, alignItems: 'flex-start', marginTop: 0 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, width: '100%' }}>
                  <Feather name="map-pin" size={14} color={c.mutedForeground} />
                  <Text style={[styles.bodyLine, { color: c.mutedForeground, flex: 1 }]}>
                    {t('jobd_no_address')}
                  </Text>
                </View>
                {perms.canEditAddress && jobHasAddress(serverJob) && canUpdateJobAddress(serverJob) ? (
                  <TouchableOpacity
                    style={[styles.publishBtn, { backgroundColor: c.primary, alignSelf: 'stretch' }]}
                    onPress={() => confirmRepost(serverJob, () => router.push(`/job/${serverJob.id}/edit-address` as any))}
                    activeOpacity={0.85}
                  >
                    <Feather name="edit-2" size={15} color={c.primaryForeground} />
                    <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                      {t('jobaddr_update_title')}
                    </Text>
                  </TouchableOpacity>
                ) : perms.canEditAddress && canAddJobAddress(serverJob) ? (
                  <TouchableOpacity
                    style={[styles.publishBtn, { backgroundColor: c.primary, alignSelf: 'stretch' }]}
                    onPress={() => router.push(`/job/${serverJob.id}/address` as any)}
                    activeOpacity={0.85}
                  >
                    <Feather name="plus" size={15} color={c.primaryForeground} />
                    <Text style={[styles.publishText, { color: c.primaryForeground }]}>
                      {t('jobd_add_address')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </>
          )}

          {/* JobMilestoneResponse shape confirmed from the live schema: id,
              sequence, scheduled_at (required), expected_hours, status,
              started_at, completed_at, note. */}
          {milestones.length > 0 ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_milestones')}</Text>
                {/* ROUND 18: the "Edit tasks" link opened a blank screen and is
                    gone. Tasks are edited through Edit Job ("Save and repost"),
                    which is the single edit path. */}
              </View>
              {milestones.map((m, i) => {
                const mHours = taskExpectedHours(m);
                const feedbackCount = taskFeedbackCounts[m.id] ?? 0;
                // LOCAL day + the stored window: "Thu 22 Oct · 8:00 AM - 11:00 AM"
                // instead of the raw UTC stamp and the raw "Preferred time" text.
                const local = localStartOf(m.scheduled_at);
                const segment = taskSegments[i] ?? null;
                const mDayLabel = formatDayLabel(
                  local?.day ?? null,
                  scheduleMonths,
                  scheduleWeekdays
                );
                // Sorted + merged ranges, never a comma-separated wall of raw
                // slot labels: five adjacent 3-hour slots read as one window.
                const slotRanges = mergedSlotRanges(m.time_slots);
                const mWindow =
                  slotRanges.length > 0
                    ? slotRanges
                        .map((range) =>
                          formatWindowLabel(
                            clockOf(range.startMinutes),
                            clockOf(range.endMinutes),
                            scheduleMeridiem
                          )
                        )
                        .join(', ')
                    : segment && local
                    ? formatWindowLabel(
                        clockOf(segment.startMinutes),
                        segment.endMinutes !== null ? clockOf(segment.endMinutes) : local.clock,
                        scheduleMeridiem
                      )
                    : local
                      ? formatTimeLabel(local.clock, scheduleMeridiem)
                      : '';
                const mDate = [mDayLabel, mWindow].filter((part) => part.length > 0).join(' · ');
                const mStatusKey = milestoneStatusLabelKey(m.status);
                const mHoursText =
                  mHours === null
                    ? ''
                    : ` · ${mHours === 1
                        ? t('post_hours_value', { n: mHours })
                        : t('post_hours_value_plural', { n: mHours })}`;
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.noBidsCard,
                      {
                        backgroundColor: c.card,
                        borderColor: c.border,
                        alignItems: 'flex-start',
                        marginTop: i === 0 ? 0 : 10,
                        gap: 4,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={[styles.milestoneTitle, { color: c.text }]}>
                        {t('jobd_milestone_n', { n: i + 1 })}
                      </Text>
                      {mStatusKey ? (
                        <View
                          style={[
                            styles.sortChip,
                            { backgroundColor: c.muted, paddingHorizontal: 8, paddingVertical: 3 },
                          ]}
                        >
                          <Text style={[styles.sortChipText, { color: c.mutedForeground }]}>
                            {t(mStatusKey)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {mDate ? (
                      <Text style={[styles.metaLine, { color: c.mutedForeground }]}>
                        {mDate + mHoursText}
                      </Text>
                    ) : null}
                    {m.note ? (
                      <Text style={[styles.bodyLine, { color: c.mutedForeground }]}>{m.note}</Text>
                    ) : null}
                    {/* Task feedback history (denials/disputes). A small link, not a
                        new card layout: the count badge only appears when the Task
                        already has entries. */}
                    {perms.isOwner || perms.isProviderViewer ? (
                      <TouchableOpacity
                        style={styles.taskFeedbackLink}
                        onPress={() =>
                          router.push(
                            `/job/${serverJob.id}/task-feedback?milestoneId=${m.id}&task=${i + 1}&role=${
                              perms.isOwner ? 'CLIENT' : 'PROVIDER'
                            }` as any
                          )
                        }
                        activeOpacity={0.85}
                        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      >
                        <Feather name="message-square" size={13} color={c.primary} />
                        <Text style={[styles.taskFeedbackText, { color: c.primary }]}>
                          {t('fb_task_feedback')}
                        </Text>
                        {feedbackCount > 0 ? (
                          <View
                            style={[styles.taskFeedbackBadge, { backgroundColor: c.primary }]}
                          >
                            <Text
                              style={[
                                styles.taskFeedbackBadgeText,
                                { color: c.primaryForeground },
                              ]}
                            >
                              {feedbackCount}
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : null}

          {/* JobStatusHistoryResponse shape confirmed from the live schema: id,
              status (JobStatus), note, changed_by, created_at. */}
          {history.length > 0 ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_history')}</Text>
              </View>
              {history.map((h, i) => {
                const hKey = jobStatusLabelKey(h.status);
                const when = formatDateTime(h.created_at);
                return (
                  <View
                    key={h.id}
                    style={[
                      styles.noBidsCard,
                      {
                        backgroundColor: c.card,
                        borderColor: c.border,
                        alignItems: 'flex-start',
                        marginTop: i === 0 ? 0 : 10,
                        gap: 2,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Feather name="git-commit" size={13} color={c.mutedForeground} />
                      <Text style={[styles.milestoneTitle, { color: c.text }]}>
                        {hKey ? t(hKey) : h.status}
                      </Text>
                    </View>
                    {when ? (
                      <Text style={[styles.metaLine, { color: c.mutedForeground }]}>{when}</Text>
                    ) : null}
                    {h.note ? (
                      <Text style={[styles.bodyLine, { color: c.mutedForeground }]}>{h.note}</Text>
                    ) : null}
                  </View>
                );
              })}
            </>
          ) : null}

          {/* JobAttachmentResponse shape confirmed from the spec's own schema (NOT from
              the placeholder [] in the 201 example): id, media_type (an UNCONSTRAINED
              string — the document defines no enum), media_url (nullable), position,
              created_at. Entries are shown in position order, and an image-like entry
              with a usable URL renders a real thumbnail — the same media_type rule the
              service galleries use, so nothing about the shape is guessed. */}
          {attachments.length > 0 ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>{t('jobd_attachments')}</Text>
              </View>
              {attachments.map((a) => (
                <View
                  key={a.id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}
                >
                  {hasUsableUrl(a.media_url) && classifyMediaType(a.media_type) === 'image' ? (
                    <Image
                      source={{ uri: a.media_url as string }}
                      style={{ width: 36, height: 36, borderRadius: 8 }}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <Feather name="paperclip" size={13} color={c.mutedForeground} />
                  )}
                  <Text style={[styles.bodyLine, { color: c.text, flex: 1 }]} numberOfLines={1}>
                    {a.media_url ?? a.media_type}
                  </Text>
                  {/* Remove one attachment (DELETE .../attachments/{attachment_id}) —
                      confirmed first, disabled while that row is in flight, and only
                      shown for an entry that is really present in the held job. */}
                  {canRemoveJobAttachment(serverJob, a.id) ? (
                    <TouchableOpacity
                      onPress={() => confirmRemoveAttachment(a.id, a.media_url ?? a.media_type)}
                      disabled={removingId === a.id}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={{ padding: 4 }}
                      activeOpacity={0.7}
                    >
                      {removingId === a.id ? (
                        <ActivityIndicator size="small" color={c.destructive} />
                      ) : (
                        <Feather name="trash-2" size={15} color={c.destructive} />
                      )}
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          {/* Cancellation details only exist once the job is cancelled. */}
          {cancelled ? (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: c.text }]}>
                  {t('jobd_cancel_section')}
                </Text>
              </View>
              <View
                style={[
                  styles.noBidsCard,
                  {
                    backgroundColor: c.card,
                    borderColor: c.border,
                    alignItems: 'flex-start',
                    marginTop: 0,
                    gap: 4,
                  },
                ]}
              >
                {serverJob.cancellation_reason ? (
                  <Text style={[styles.bodyLine, { color: c.text }]}>
                    {t('jobd_cancel_reason')}: {serverJob.cancellation_reason}
                  </Text>
                ) : null}
                {serverJob.cancellation_notes ? (
                  <Text style={[styles.bodyLine, { color: c.text }]}>
                    {t('jobd_cancel_notes')}: {serverJob.cancellation_notes}
                  </Text>
                ) : null}
                {cancelledOn ? (
                  <Text style={[styles.metaLine, { color: c.mutedForeground }]}>{cancelledOn}</Text>
                ) : null}
                <Text style={[styles.metaLine, { color: c.mutedForeground }]}>
                  {serverJob.cancellation_fee_charged
                    ? t('jobd_cancel_fee')
                    : t('jobd_cancel_no_fee')}
                </Text>
              </View>
            </>
          ) : null}

          {/* Offers: the job's OWN client sees the real bid preview (same hook
              and endpoint as the Bids screen, top 3 by the server's split) with
              "View Bids" opening the full list. Providers never get the
              client-only message; they simply get nothing here. A job with no
              bids shows the section's own "No offers yet" state, never the old
              "Offers aren't shown" dead end. */}
          {perms.isOwner ? (
            <JobOffersSection
              jobId={serverJob.id}
              tasks={taskWindows}
              canView
              onViewAll={() => router.push(`/job/${serverJob.id}/bids` as any)}
            />
          ) : null}
        </ScrollView>
      </View>
    );
  }


  // Non-numeric id — a legacy 'j1'/'j2' deep link into the mock catalogue
  // that was removed with the mock data. Honest not-found state.
  return (
    <View style={[styles.root, { backgroundColor: 'transparent', paddingTop: insets.top }]}>
      <EmptyState icon="alert-circle" title={t('job_not_found')} />
    </View>
  );

}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'Manrope_700Bold', fontSize: 16, marginHorizontal: 8 },
  restartBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingVertical: 10, marginTop: 10 },
  restartText: { fontFamily: 'Manrope_500Medium', fontSize: 13 },
  noBidsCard: { borderWidth: 1, borderRadius: 16, padding: 20, alignItems: 'center', gap: 8, marginTop: 20 },
  noBidsTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  noBidsSub: { fontFamily: 'Manrope_400Regular', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  noBidsActions: { flexDirection: 'row', gap: 10, marginTop: 10, width: '100%' },
  restartBtnFull: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  restartFullText: { fontFamily: 'Manrope_600SemiBold', fontSize: 13 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 10 },
  sectionTitle: { fontFamily: 'Manrope_700Bold', fontSize: 16 },
  viewAll: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  sortChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  sortChipText: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusCard: { alignItems: 'center', gap: 8, borderRadius: 16, padding: 24, marginTop: 10 },
  statusText: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  cancelBtn: { marginTop: 24, borderWidth: 1, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  publishBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  publishBtnBusy: { opacity: 0.6 },
  publishText: { fontFamily: 'Manrope_600SemiBold', fontSize: 14 },
  metaLine: { fontFamily: 'Manrope_400Regular', fontSize: 12, textAlign: 'left' },
  metaLineStrong: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, textAlign: 'left' },
  hero: {
    // FULL-BLEED green block with ROUNDED BOTTOM CORNERS (the same 22dp the
    // Services/Jobs green header uses). No fade strip below it any more, so
    // there is nothing for a corner to clash with — and no gradient code left
    // on this screen.
    paddingHorizontal: 20,
    paddingBottom: 18,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  heroBackRow: { marginBottom: 12 },
  heroTitle: { fontFamily: 'Manrope_700Bold', fontSize: 20, lineHeight: 26 },
  heroSubtitle: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
    opacity: 0.85,
  },
  // ── Info tile grid (heading + value; rows of two, EQUAL widths) ──────────
  // FIX (alignment): percentage widths plus margins made the right-hand column
  // stop a few dp short of the full-width buttons below. The grid is now rows
  // of two flex:1 tiles separated by a fixed 10dp gap, so the tiles, the buttons
  // and the cards all share exactly the same content width.
  infoGrid: { gap: 10 },
  infoRow: { flexDirection: 'row', gap: 10 },
  infoTile: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
    justifyContent: 'center',
  },
  infoHeading: { fontFamily: 'Manrope_500Medium', fontSize: 12 },
  // Action buttons: equal halves of one row, full width when alone.
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtnFlex: { flex: 1, minWidth: 0 },
  infoValue: { fontFamily: 'Manrope_600SemiBold', fontSize: 15 },
  bodyLine: { fontFamily: 'Manrope_400Regular', fontSize: 13, lineHeight: 20, textAlign: 'left' },
  milestoneTitle: { fontFamily: 'Manrope_700Bold', fontSize: 13 },
  taskFeedbackLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    marginTop: 2,
    minHeight: 36,
  },
  taskFeedbackText: { fontFamily: 'Manrope_600SemiBold', fontSize: 12 },
  taskFeedbackBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  taskFeedbackBadgeText: { fontFamily: 'Manrope_700Bold', fontSize: 10 },
});
