/**
 * reminders.ts — the REAL sources behind the single floating banner.
 *
 * WHAT THE LIVE API ACTUALLY EXPOSES (nothing here is invented):
 *   • GET /api/v1/jobs → JobListItem[] with `status` + `scheduled_at`
 *       PROVIDER_ASSIGNED / IN_PROGRESS  → an assigned job, and its scheduled
 *                                          start is a real appointment time.
 *       PAYMENT_PENDING                  → the backend says this job is waiting
 *                                          for payment; the job's own payment
 *                                          screen is the real destination.
 *   • GET /users/verification-status (when deployed) → the per-document state,
 *     which is what the documents reminder reads.
 *
 * WHAT IT DOES NOT EXPOSE, and therefore never produces:
 *   • a cross-job dues feed with a due DATE, so a payment banner carries no
 *     invented deadline (it says the job is waiting for payment, nothing more);
 *   • a reminders endpoint (GET /me/reminders is proposed, not live), so the
 *     client never depends on it.
 *
 * Only ONE candidate is ever rendered: lib/reminderBanners.pickVisibleBanner
 * applies payment > appointment > documents > welcome.
 */

import type { BannerCandidate } from '@/lib/reminderBanners';

/** How far ahead an assigned job counts as "starting soon". */
export const REMINDER_WINDOW_MS = 24 * 3_600_000;

const PAID_STATUSES: readonly string[] = ['PAYMENT_PENDING'];
const ASSIGNED_STATUSES: readonly string[] = ['PROVIDER_ASSIGNED', 'IN_PROGRESS'];

export function isPaymentPendingStatus(status: unknown): boolean {
  return typeof status === 'string' && PAID_STATUSES.includes(status);
}

export function isAssignedStatus(status: unknown): boolean {
  return typeof status === 'string' && ASSIGNED_STATUSES.includes(status);
}

/** The minimum a job row must carry for a reminder. */
export interface ReminderJobLike {
  id: number;
  status?: string | null;
  scheduled_at?: string | null;
  title?: string | null;
}

export interface ReminderSources {
  /** The signed-in user's jobs (GET /jobs). `null` = not read yet. */
  jobs: readonly ReminderJobLike[] | null;
  nowMs: number;
  /** Documents still missing, from a REAL verification-status answer. */
  documentsMissing: number;
  /** True only when the verification-status endpoint answered. */
  documentsFromServer: boolean;
}

function scheduledMs(job: ReminderJobLike): number | null {
  if (!job || typeof job.scheduled_at !== 'string') return null;
  const ms = Date.parse(job.scheduled_at);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Payment reminders first (highest priority), then appointments inside the next
 * 24 hours, then the documents banner. Urgency is a comparable number: for
 * payments a row flagged by the backend outranks nothing else in its kind, and
 * for appointments the sooner start wins.
 */
export function buildReminderCandidates(sources: ReminderSources): BannerCandidate[] {
  const { jobs, nowMs, documentsMissing, documentsFromServer } = sources;
  const candidates: BannerCandidate[] = [];

  if (Array.isArray(jobs)) {
    for (const job of jobs) {
      if (!job || typeof job.id !== 'number') continue;
      if (isPaymentPendingStatus(job.status)) {
        candidates.push({
          kind: 'payment',
          id: `payment-${job.id}`,
          urgency: 1,
          title: 'reminder_payment_title',
          subtitle: 'reminder_payment_sub',
          actionLabel: 'reminder_payment_action',
        });
      }
    }

    for (const job of jobs) {
      if (!job || typeof job.id !== 'number') continue;
      if (!isAssignedStatus(job.status)) continue;
      const startMs = scheduledMs(job);
      if (startMs === null) continue;
      const delta = startMs - nowMs;
      if (delta < 0 || delta > REMINDER_WINDOW_MS) continue;
      candidates.push({
        kind: 'reminder',
        id: `job-${job.id}`,
        // An earlier start is more urgent: 24h left → 0, 0h left → 24.
        urgency: 24 - delta / 3_600_000,
        title: 'reminder_appointment_title',
        subtitle: 'reminder_appointment_sub',
        actionLabel: 'reminder_appointment_action',
      });
    }
  }

  // Documents only when the endpoint really answered — otherwise the banner
  // would claim "missing" for every account on a server that has no endpoint.
  if (documentsFromServer && documentsMissing > 0) {
    candidates.push({
      kind: 'documents',
      id: 'documents',
      urgency: documentsMissing,
      title: 'docs_banner_title',
      subtitle: 'docs_banner_body',
      actionLabel: 'docs_banner_action',
    });
  }

  return candidates;
}

/** Where tapping a banner goes — always a real route, never a dead button. */
export function reminderRoute(candidate: BannerCandidate | null): string | null {
  if (!candidate) return null;
  if (candidate.kind === 'payment') {
    const id = candidate.id.replace(/^payment-/, '');
    return /^\d+$/.test(id) ? `/payment?jobId=${id}` : null;
  }
  if (candidate.kind === 'reminder') {
    const id = candidate.id.replace(/^job-/, '');
    return /^\d+$/.test(id) ? `/job/${id}` : null;
  }
  if (candidate.kind === 'documents') return '/profile/documents';
  return null;
}
