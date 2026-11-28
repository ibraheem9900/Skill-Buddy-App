/**
 * creditPoints.ts — credit-point rules, integer only.
 *
 * The live API stores points as an INTEGER count (CreditWalletResponse.balance,
 * CreditTransactionResponse.points). The only documented conversion is
 *
 *     1 point = €0.10        (shown to the client as supplementary info)
 *
 * so a point-to-euro figure is `points * 10` CENTS — integer arithmetic with no
 * float anywhere. A euro amount sent by the backend always WINS: this helper is
 * for a client-side caption, never for a payment.
 *
 * Points earned / redeemed / refunded are REAL columns of the API
 * (CreditTransactionType: EARNED, REDEEMED, REFUND, ADJUSTMENT). "Refunded as
 * points" is the REFUND type; there is no separate refund-as-money ledger.
 */

export const CENTS_PER_POINT = 10;

/** `points × €0.10` in integer cents; null for an unreadable count. */
export function pointsToCents(points: number | null | undefined): number | null {
  if (typeof points !== 'number' || !Number.isFinite(points)) return null;
  return Math.round(points) * CENTS_PER_POINT;
}

/**
 * The same conversion in points, from a euro-cent amount. Rounds DOWN to whole
 * points (a fraction of a point cannot be redeemed) and is display-only.
 */
export function centsToPoints(cents: number | null | undefined): number | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return null;
  return Math.floor(cents / CENTS_PER_POINT);
}

/** '+12' / '−5' / '0' — the signed point amount shown on a row. */
export function signedPoints(points: number | null | undefined): string {
  if (typeof points !== 'number' || !Number.isFinite(points)) return '—';
  const rounded = Math.round(points);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded)}`;
}

/** Σ of the points in a list of rows (integer, no rounding surprises). */
export function sumPoints(rows: readonly { points?: number | null }[] | null | undefined): number {
  if (!Array.isArray(rows)) return 0;
  let total = 0;
  for (const row of rows) {
    if (typeof row?.points === 'number' && Number.isFinite(row.points)) total += Math.round(row.points);
  }
  return total;
}

/**
 * Three payment statuses for a due/instalment row, decided by the SERVER's date
 * payload where possible. `paid` always wins; otherwise the due date decides,
 * and a row without a readable date is 'unknown' rather than "overdue".
 */
export type DueStatus = 'paid' | 'upcoming' | 'overdue' | 'unknown';

export function dueStatus(
  dueIso: string | null | undefined,
  nowMs: number,
  paid = false
): DueStatus {
  if (paid) return 'paid';
  if (!dueIso) return 'unknown';
  const due = Date.parse(dueIso);
  if (!Number.isFinite(due)) return 'unknown';
  return due < nowMs ? 'overdue' : 'upcoming';
}
