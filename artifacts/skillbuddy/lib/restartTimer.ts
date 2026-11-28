/**
 * restartTimer.ts — the "Reopen timer" action of the no-bids screen.
 *
 * POST /jobs/{job_id}/restart-timer exists, and JobResponse carries
 * `timer_restart_count` + `can_restart_timer`, so this is a REAL feature.
 *
 * The limit: the spec has no `restarts_max`, so the product's 3 restarts live in
 * RESTART_LIMIT here (needs boss confirmation). The backend's own
 * `can_restart_timer=false` always wins over the local count.
 */

/** The product's restart allowance. Needs boss confirmation (spec has no field). */
export const RESTART_LIMIT = 3;

export interface RestartState {
  used: number;
  max: number;
  remaining: number;
  canRestart: boolean;
  /** Why not, for the disabled explanation. */
  reason: 'limit' | 'bidding_open' | 'not_your_job' | 'closed' | 'unknown' | null;
}

/** Read the restart state from a real job row. Never invents a count. */
export interface RestartJobRow {
  timer_restart_count?: number | null;
  can_restart_timer?: boolean | null;
  is_bidding_open?: boolean | null;
  status?: string | null;
}

export function restartState(
  job: RestartJobRow | null | undefined,
  options: { isClient?: boolean } = {}
): RestartState {
  if (!job) return { used: 0, max: RESTART_LIMIT, remaining: RESTART_LIMIT, canRestart: false, reason: 'unknown' };
  const used = typeof job.timer_restart_count === 'number' && job.timer_restart_count >= 0 ? job.timer_restart_count : 0;
  const max = RESTART_LIMIT;
  const remaining = Math.max(0, max - used);

  if (options.isClient === false) {
    return { used, max, remaining, canRestart: false, reason: 'not_your_job' };
  }
  if (job.status === 'CANCELLED' || job.status === 'CLOSED' || job.status === 'COMPLETED' || job.status === 'APPROVED') {
    return { used, max, remaining, canRestart: false, reason: 'closed' };
  }
  if (job.can_restart_timer === false) {
    return { used, max, remaining, canRestart: false, reason: remaining === 0 ? 'limit' : 'bidding_open' };
  }
  if (remaining === 0) return { used, max, remaining, canRestart: false, reason: 'limit' };
  return { used, max, remaining, canRestart: true, reason: null };
}

/** The label data: "Restarts used 1 of 3". */
export function restartUsageLabel(state: RestartState): { used: number; max: number } {
  return { used: state.used, max: state.max };
}

/**
 * The outcome of a real restart call:
 *   ok           — refresh the timer card and the bids screen
 *   limit        — 409/limit reached: switch the button off with the explanation
 *   not_found    — capability off for the session (the endpoint is gone)
 *   error        — transient, keep the button enabled and offer retry
 */
export type RestartOutcome = 'ok' | 'limit' | 'not_found' | 'error';

export function restartOutcomeFromStatus(status: number | null | undefined): RestartOutcome {
  if (status === 200 || status === 201 || status === 202) return 'ok';
  if (status === 404 || status === 405 || status === 501) return 'not_found';
  if (status === 409 || status === 422 || status === 429) return 'limit';
  return 'error';
}
