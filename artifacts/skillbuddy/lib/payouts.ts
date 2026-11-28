/**
 * payouts.ts — the three pilot earning cards, computed ONLY from real data.
 *
 * LIVE API (GET /api/v1/wallet/provider): `wallet.balance`, optional
 * `available_balance` and `held_balance`, plus a flat transaction list. There is
 * no payout object, no payout list, no `next_payout_date` and no cutoff.
 *
 * Therefore:
 *   PENDING earnings   = wallet.held_balance when the server sent it (real
 *                        money currently on hold). The JOBS it belongs to are not
 *                        linked in the transaction rows → "not available".
 *   COMPLETED payouts  = Σ rows whose type is a payout. The live enum has NO
 *                        payout type (ESCROW_RELEASE / CANCELLATION_COMPENSATION /
 *                        ADJUSTMENT only), so this card is "Not available yet".
 *   WEEKLY SCHEDULE    = next payout date / cutoff → "Not available yet".
 *
 * An unknown figure is `null`, never €0.00. A successful read with no rows is 0.
 * All week grouping is Monday–Sunday in Europe/Tallinn (lib/tallinnWeek).
 */

import { centsOf } from '@/lib/earnings';
import {
  PROVIDER_CATEGORIES_AVAILABLE,
  providerCategoryOf,
  type WalletRowLike,
} from '@/lib/walletCategories';
import { tallinnWeekStart, tallinnWeekEnd, tallinnWeekKey } from '@/lib/tallinnWeek';

export interface ProviderWalletLike {
  balance?: string | number | null;
  available_balance?: string | number | null;
  held_balance?: string | number | null;
}

export interface PayoutSummary {
  balanceCents: number | null;
  availableCents: number | null;
  /** Real on-hold money — the "pending earnings" figure when present. */
  pendingCents: number | null;
  /** The jobs behind the pending money: the API does not link them. */
  pendingJobsAvailable: boolean;
  /** Σ completed payout rows; null while the enum has no payout type. */
  completedCents: number | null;
  completedAvailable: boolean;
  /** The next payout date/cutoff; null while the API sends neither. */
  nextPayoutDate: string | null;
  scheduleAvailable: boolean;
}

export function payoutSummary(
  wallet: ProviderWalletLike | null | undefined,
  rows: readonly WalletRowLike[] | null | undefined
): PayoutSummary {
  const balanceCents = centsOf(wallet?.balance ?? null);
  const availableCents = centsOf(wallet?.available_balance ?? null);
  const pendingCents = centsOf(wallet?.held_balance ?? null);

  const payoutAvailable = PROVIDER_CATEGORIES_AVAILABLE.has('payout');
  let completedCents: number | null = null;
  if (payoutAvailable) {
    let total = 0;
    let readable = true;
    for (const row of Array.isArray(rows) ? rows : []) {
      if (providerCategoryOf(row.transaction_type) !== 'payout') continue;
      const cents = centsOf(row.amount);
      if (cents === null) {
        readable = false;
        break;
      }
      total += cents;
    }
    completedCents = readable ? total : null;
  }

  return {
    balanceCents,
    availableCents,
    pendingCents,
    pendingJobsAvailable: false,
    completedCents,
    completedAvailable: payoutAvailable,
    nextPayoutDate: null,
    scheduleAvailable: false,
  };
}

export interface TallinnWeekGroup<T> {
  weekStartMs: number;
  weekEndMs: number;
  weekKey: string;
  rows: T[];
  /** Signed total of the readable rows, integer cents. */
  totalCents: number;
}

/**
 * Group transaction rows into Tallinn Monday–Sunday weeks, newest week first.
 * Rows with an unreadable date are dropped (never placed in "this week").
 */
export function groupByTallinnWeek<T extends { created_at?: string | null; amount?: string | number | null }>(
  rows: readonly T[] | null | undefined
): TallinnWeekGroup<T>[] {
  const groups = new Map<number, TallinnWeekGroup<T>>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.created_at) continue;
    const ms = Date.parse(row.created_at);
    if (!Number.isFinite(ms)) continue;
    const start = tallinnWeekStart(ms);
    if (!Number.isFinite(start)) continue;
    let group = groups.get(start);
    if (!group) {
      group = {
        weekStartMs: start,
        weekEndMs: tallinnWeekEnd(start),
        weekKey: tallinnWeekKey(ms),
        rows: [],
        totalCents: 0,
      };
      groups.set(start, group);
    }
    group.rows.push(row);
    const cents = centsOf(row.amount ?? null);
    if (cents !== null) group.totalCents += cents;
  }
  return Array.from(groups.values()).sort((a, b) => b.weekStartMs - a.weekStartMs);
}
