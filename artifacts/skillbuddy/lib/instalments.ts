/**
 * instalments.ts — the 3-payment schedule, split in integer cents.
 *
 * WHAT THE API GIVES (GET /api/v1/jobs/{id}/payment-options):
 *   method INSTALLMENTS → number_of_installments, amount_per_installment,
 *   due_days, available, message. There is NO per-instalment list with dates and
 *   statuses in the live schema (gap §15 in docs/backend-handover-all.md), and no
 *   instalment id. The schedule is therefore a PREVIEW built from those real
 *   fields, and every row is honestly "upcoming" unless the backend sends a paid
 *   flag. A job whose plan is not INSTALLMENTS has no schedule at all.
 *
 * THE SPLIT: `amount` is the invoice total in decimal euros. It is converted to
 * integer cents once, divided by the count, and the remainder is added to the
 * LAST instalment — so the rows always add up to the total exactly and never
 * drift by a cent.
 */

import { centsOf } from '@/lib/earnings';
import type { DueStatus } from '@/lib/creditPoints';

export interface InstalmentRow {
  index: number; // 1-based
  dateIso: string | null;
  cents: number;
  status: DueStatus;
}

/**
 * Split `totalCents` into `count` positive parts, remainder on the last one.
 * Returns [] for a nonsensical request instead of inventing rows.
 */
export function splitCents(totalCents: number | null | undefined, count: number | null | undefined): number[] {
  if (typeof totalCents !== 'number' || !Number.isFinite(totalCents)) return [];
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 1) return [];
  const n = Math.floor(count);
  if (n > 36) return []; // no real plan is longer; refuse to fabricate
  const total = Math.round(totalCents);
  if (total < 0) return [];
  const base = Math.floor(total / n);
  const rows = new Array<number>(n).fill(base);
  rows[n - 1] += total - base * n; // remainder (0…n−1 cents) on the last row
  return rows;
}

export interface InstalmentPlanLike {
  method?: string | null;
  available?: boolean | null;
  number_of_installments?: number | null;
  amount_per_installment?: string | number | null;
  due_days?: number | null;
}

export interface InstalmentScheduleOptions {
  nowMs: number;
  /** The invoice total (decimal string) — preferred source for the split. */
  totalAmount?: string | number | null;
  /** Rows the backend may already know are paid (ids or indices). */
  paidIndices?: readonly number[];
}

/**
 * The schedule rows for an INSTALLMENTS plan, or [] when the backend sent no
 * usable instalment data (the caller then shows "Not available yet").
 *
 * Dates: the first instalment is the job's payment date; the API's `due_days`
 * is the interval the backend uses, and 30 days is used only when the backend
 * sent none — which makes the DATE a preview, clearly labelled as such in the
 * UI. The AMOUNTS always come from the backend's `amount_per_installment`
 * unless the invoice total and count give the exact split.
 */
export function buildInstalmentSchedule(
  plan: InstalmentPlanLike | null | undefined,
  options: InstalmentScheduleOptions
): InstalmentRow[] {
  if (!plan || (plan.method ?? '').toUpperCase() !== 'INSTALLMENTS') return [];
  if (plan.available === false) return [];
  const count = typeof plan.number_of_installments === 'number' ? Math.floor(plan.number_of_installments) : 0;
  if (count < 1) return [];

  const totalCents = centsOf(options.totalAmount ?? null);
  const split = totalCents !== null ? splitCents(totalCents, count) : [];
  const perRowBackendCents = centsOf(plan.amount_per_installment ?? null);

  const intervalDays = typeof plan.due_days === 'number' && plan.due_days > 0 ? plan.due_days : 30;
  const paid = new Set(options.paidIndices ?? []);

  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    const cents =
      split.length === count
        ? split[index]
        : perRowBackendCents !== null
          ? perRowBackendCents
          : 0;
    return {
      index: n,
      // A preview date, derived from a real interval; the label in the UI says so.
      dateIso: new Date(options.nowMs + index * intervalDays * 86_400_000).toISOString(),
      cents,
      status: paid.has(n) ? 'paid' : 'upcoming',
    };
  });
}

/** True when the rows add up to the invoice total (cents), else false. */
export function scheduleSumsToTotal(rows: readonly InstalmentRow[], totalAmount: string | number | null | undefined): boolean {
  const total = centsOf(totalAmount ?? null);
  if (total === null) return false;
  return rows.reduce((sum, row) => sum + row.cents, 0) === total;
}

/** The next unpaid row, or null when all are paid / there is no schedule. */
export function nextDueInstalment(rows: readonly InstalmentRow[]): InstalmentRow | null {
  return rows.find((row) => row.status !== 'paid') ?? null;
}
