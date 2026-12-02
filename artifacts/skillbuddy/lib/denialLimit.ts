/**
 * denialLimit.ts — the "max 2 denials" rule, counted from REAL feedback rows.
 *
 * JobResponse carries no denial counter, but GET
 * /api/v1/jobs/{job_id}/milestones/{milestone_id}/feedback returns every
 * denial/dispute on a Task (see lib/taskFeedback). This module counts the
 * DENIAL entries in that list — nothing is stored locally and no number is
 * invented: when the endpoint is unavailable the caller simply has no list and
 * shows nothing.
 *
 * The rule itself (2) is the product's; the CREATE side is still hidden behind
 * FEEDBACK_DISPUTE_CREATE_ENABLED because its request body is undocumented.
 */

/** Denials allowed per Task before the client must approve or dispute. */
export const MAX_TASK_DENIALS = 2;

export interface DenialUsage {
  used: number;
  limit: number;
  remaining: number;
  /** True once the allowance is spent — a third denial is not permitted. */
  reached: boolean;
}

type Kinded = { kind?: unknown } | null | undefined;

/** Count the DENIAL rows in a feedback list; anything else is ignored. */
export function countDenials(items: readonly Kinded[] | null | undefined): number {
  if (!Array.isArray(items)) return 0;
  let count = 0;
  for (const item of items) {
    const kind = item?.kind;
    if (typeof kind === 'string' && kind.trim().toUpperCase() === 'DENIAL') count += 1;
  }
  return count;
}

/** How much of the per-Task denial allowance is used. */
export function denialUsage(
  items: readonly Kinded[] | null | undefined,
  limit: number = MAX_TASK_DENIALS
): DenialUsage {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.trunc(limit) : MAX_TASK_DENIALS;
  const used = countDenials(items);
  return {
    used,
    limit: safeLimit,
    remaining: Math.max(0, safeLimit - used),
    reached: used >= safeLimit,
  };
}
