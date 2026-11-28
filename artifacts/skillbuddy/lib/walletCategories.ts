/**
 * walletCategories.ts — ONE mapping from the REAL wallet transaction enums to
 * the five wallet tabs. Nothing is inferred, nothing is faked.
 *
 * PROVIDER WALLET — GET /api/v1/wallet/provider, enum ProviderWalletTransactionType
 * (verified in openapi.json on 2026-11-28, exactly three values):
 *
 *   ESCROW_RELEASE             money released to the pilot for a finished job
 *                              → category 'earnings'
 *   CANCELLATION_COMPENSATION  the pilot's share of a client cancellation fee
 *                              → category 'cancellation_credit'
 *   ADJUSTMENT                 a manual correction, direction unknown
 *                              → category 'adjustment' (shown, but never summed
 *                                 into credits or penalties)
 *
 * There is NO penalty type, NO refund type, NO payout type and NO commission/VAT
 * type in the live enum. Those wallet tabs therefore show "Not available yet"
 * (the endpoint exists but cannot answer), rather than an invented €0.00 — see
 * docs/backend-handover-all.md §12–§14.
 *
 * CLIENT CREDIT WALLET — GET /api/v1/wallet/credits, enum CreditTransactionType
 * (verified, exactly four values):
 *   EARNED      points earned by completing/using the platform   → 'earned'
 *   REDEEMED    points spent as a payment method                 → 'redeemed'
 *   REFUND      points returned (a refund granted as points)     → 'refunded'
 *   ADJUSTMENT  a manual correction                              → 'adjustment'
 */

import { centsOf } from '@/lib/earnings';

export type ProviderCategory =
  | 'earnings'
  | 'cancellation_credit'
  | 'adjustment'
  | 'penalty'
  | 'refund'
  | 'payout'
  | 'unknown';

export type CreditCategory = 'earned' | 'redeemed' | 'refunded' | 'adjustment' | 'unknown';

/** Every provider type the live API documents, mapped with its meaning. */
export const PROVIDER_TX_CATEGORY: Record<string, ProviderCategory> = {
  ESCROW_RELEASE: 'earnings',
  CANCELLATION_COMPENSATION: 'cancellation_credit',
  ADJUSTMENT: 'adjustment',
  /**
   * The values below are NOT in the live enum. They are listed so that a future
   * backend addition lands in the right tab automatically instead of appearing
   * as an unknown row, and so the handover doc and the code agree on the names.
   */
  PENALTY: 'penalty',
  PENALTY_DEDUCTION: 'penalty',
  REFUND: 'refund',
  PAYOUT: 'payout',
  WEEKLY_PAYOUT: 'payout',
};

/** Every client credit type the live API documents, with its meaning. */
export const CREDIT_TX_CATEGORY: Record<string, CreditCategory> = {
  EARNED: 'earned',
  REDEEMED: 'redeemed',
  REFUND: 'refunded',
  ADJUSTMENT: 'adjustment',
};

/** Unknown strings are NEVER silently bucketed as earnings/credits. */
export function providerCategoryOf(type: string | null | undefined): ProviderCategory {
  if (typeof type !== 'string') return 'unknown';
  return PROVIDER_TX_CATEGORY[type.toUpperCase()] ?? 'unknown';
}

export function creditCategoryOf(type: string | null | undefined): CreditCategory {
  if (typeof type !== 'string') return 'unknown';
  return CREDIT_TX_CATEGORY[type.toUpperCase()] ?? 'unknown';
}

export interface WalletRowLike {
  id?: string | number | null;
  transaction_type?: string | null;
  amount?: string | number | null;
  points?: number | null;
  created_at?: string | null;
  description?: string | null;
  reference_type?: string | null;
  reference_id?: number | null;
}

/**
 * Σ of the rows in one provider category, in integer cents.
 *
 * Returns null (not 0) when the endpoint cannot answer at all — i.e. when the
 * live enum contains no type for that category — so the screen shows
 * "Not available yet". When the category DOES exist and the list is simply
 * empty, the honest answer is 0.
 */
export function providerCategoryTotal(
  rows: readonly WalletRowLike[] | null | undefined,
  category: ProviderCategory,
  available: boolean
): { cents: number | null; count: number } {
  if (!available) return { cents: null, count: 0 };
  const list = Array.isArray(rows) ? rows : [];
  let total = 0;
  let count = 0;
  for (const row of list) {
    if (providerCategoryOf(row.transaction_type) !== category) continue;
    const cents = centsOf(row.amount);
    if (cents === null) return { cents: null, count };
    total += cents;
    count += 1;
  }
  return { cents: total, count };
}

/** The live provider enum has these categories; anything else is unavailable. */
export const PROVIDER_CATEGORIES_AVAILABLE: ReadonlySet<ProviderCategory> = new Set<ProviderCategory>([
  'earnings',
  'cancellation_credit',
  'adjustment',
]);

/** Rows of one provider category (newest first, unparsed amounts preserved). */
export function providerRowsInCategory(
  rows: readonly WalletRowLike[] | null | undefined,
  category: ProviderCategory
): WalletRowLike[] {
  const list = Array.isArray(rows) ? rows : [];
  return list
    .filter((row) => providerCategoryOf(row.transaction_type) === category)
    .slice()
    .sort((a, b) => {
      const at = a.created_at ? Date.parse(a.created_at) : 0;
      const bt = b.created_at ? Date.parse(b.created_at) : 0;
      return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0);
    });
}

/** Rows of one credit category (newest first). */
export function creditRowsInCategory(
  rows: readonly WalletRowLike[] | null | undefined,
  category: CreditCategory
): WalletRowLike[] {
  const list = Array.isArray(rows) ? rows : [];
  return list
    .filter((row) => creditCategoryOf(row.transaction_type) === category)
    .slice()
    .sort((a, b) => {
      const at = a.created_at ? Date.parse(a.created_at) : 0;
      const bt = b.created_at ? Date.parse(b.created_at) : 0;
      return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0);
    });
}

/** The job reference a wallet row points at, when the API sent one. */
export function rowJobId(row: WalletRowLike | null | undefined): number | null {
  if (!row) return null;
  const type = (row.reference_type ?? '').toString().toUpperCase();
  if ((type === 'JOB' || type === 'JOB_ID') && typeof row.reference_id === 'number') {
    return row.reference_id;
  }
  return null;
}

/** Signed money for display: '+€5.00' / '−€5.00' / '€0.00'. */
export function signedEuro(cents: number | null, options: { dash?: boolean } = {}): string {
  if (cents === null) return options.dash === false ? '€0.00' : '—';
  const sign = cents > 0 ? '+' : cents < 0 ? '−' : '';
  return `${sign}€${(Math.abs(cents) / 100).toFixed(2)}`;
}
