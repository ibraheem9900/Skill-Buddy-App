/**
 * earnings.ts — the Weekly Payout figures, computed ONLY from real rows.
 *
 * THE LIVE API HAS NO EARNINGS AGGREGATE. What it does have is
 * GET /api/v1/wallet/provider → `transactions[]` with exactly three types:
 *
 *   ESCROW_RELEASE            the job's amount released to the pilot
 *   CANCELLATION_COMPENSATION the pilot's share of a client cancellation fee
 *   ADJUSTMENT                an arbitrary manual correction
 *
 * Of the five figures the product asks for, only TWO can be summed without
 * inventing a formula or a percentage:
 *
 *   total earnings       = Σ ESCROW_RELEASE            (unambiguous)
 *   cancellation credits = Σ CANCELLATION_COMPENSATION (unambiguous, extra row)
 *
 * The other three are NOT derivable from this enum — there is no PENALTY, no
 * REFUND and no COMMISSION/VAT transaction type, and ADJUSTMENT can be either
 * direction for any reason:
 *
 *   penalty deductions, refunds, platform commission, VAT → null ("Not available yet")
 *
 * A `null` is never rendered as €0.00: zero would claim "we checked and it is
 * zero", which the data cannot support. Only a genuinely empty, successfully
 * loaded week sums to 0.
 *
 * NO PERCENTAGES, NO ESTIMATED VAT, NO COMMISSION ARITHMETIC. The Dev Modules
 * example is internally inconsistent (30 − 0.99 − 1.50 = 27.51, not 27.60; 5%
 * of 24.19 = 1.21, not 1.50), so the backend must own that maths — see
 * docs/backend-handover-all.md §7.
 */

/** The subset of ProviderWalletTransactionResponse this module reads. */
export interface EarningsTransactionLike {
  id?: string | number | null;
  transaction_type?: string | null;
  amount?: string | number | null;
  description?: string | null;
  created_at?: string | null;
}

export type EarningsFigureKey =
  | 'total_earnings'
  | 'cancellation_credits'
  | 'penalty_deductions'
  | 'refunds'
  | 'platform_commission'
  | 'vat';

export interface EarningsFigure {
  key: EarningsFigureKey;
  /** `null` = the API cannot answer this; render "Not available yet". */
  cents: number | null;
  /** How many transactions the figure was summed from (0 when unknown). */
  rows: number;
}

export interface EarningsSummary {
  /** Monday 00:00 (local) of the selected week, epoch ms. */
  weekStartMs: number;
  weekEndMs: number;
  figures: EarningsFigure[];
  /** True when the week's list was read but held no transactions at all. */
  emptyWeek: boolean;
  /** Rows inside the selected week (all types). */
  weekRows: number;
}

/* ─────────────────────────────────────────────────────────── week helpers ── */

const DAY_MS = 86_400_000;

/** Local Monday 00:00 of the week containing `ms` (weeks start on Monday). */
export function weekStartOf(ms: number): number {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return NaN;
  date.setHours(0, 0, 0, 0);
  // getDay(): 0 = Sunday … 6 = Saturday; Monday is 1, Sunday belongs to -6.
  const offset = (date.getDay() + 6) % 7;
  return date.getTime() - offset * DAY_MS;
}

/** `[start, end)` — end is the next Monday 00:00. */
export function weekRange(weekStartMs: number): { start: number; end: number } {
  return { start: weekStartMs, end: weekStartMs + 7 * DAY_MS };
}

/** Move by whole weeks; `delta` is -1 / +1. */
export function shiftWeek(weekStartMs: number, delta: number): number {
  return weekStartMs + delta * 7 * DAY_MS;
}

/** Can the navigator go forward? A future week holds no transactions. */
export function canGoToNextWeek(weekStartMs: number, nowMs: number): boolean {
  return shiftWeek(weekStartMs, 1) <= weekStartOf(nowMs);
}

/** `5 Nov – 11 Nov` (locale-aware, no year when it is the current year). */
export function weekLabel(startMs: number, locale: string, nowMs: number): string {
  const start = new Date(startMs);
  const end = new Date(startMs + 6 * DAY_MS);
  if (Number.isNaN(start.getTime())) return '';
  const sameYear = start.getFullYear() === new Date(nowMs).getFullYear();
  const opts: Intl.DateTimeFormatOptions = sameYear
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  try {
    const fmt = new Intl.DateTimeFormat(locale, opts);
    return `${fmt.format(start)} – ${fmt.format(end)}`;
  } catch {
    return `${start.toLocaleDateString()} – ${end.toLocaleDateString()}`;
  }
}

/* ─────────────────────────────────────────────────────────────── the maths ── */

/** Decimal string/number → integer cents, or null when unreadable. */
export function centsOf(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

function createdMs(row: EarningsTransactionLike): number | null {
  if (!row || typeof row.created_at !== 'string') return null;
  const ms = Date.parse(row.created_at);
  return Number.isFinite(ms) ? ms : null;
}

export function transactionsInWeek(
  transactions: readonly EarningsTransactionLike[] | null | undefined,
  weekStartMs: number
): EarningsTransactionLike[] {
  if (!Array.isArray(transactions)) return [];
  const { start, end } = weekRange(weekStartMs);
  return transactions.filter((row) => {
    const ms = createdMs(row);
    return ms !== null && ms >= start && ms < end;
  });
}

/**
 * Σ of one transaction type. `null` when ANY row of that type is unreadable or
 * carries the wrong sign for the bucket, because a partial sum would be shown
 * as a total.
 */
export function sumByType(
  rows: readonly EarningsTransactionLike[],
  type: string,
  options: { requirePositive?: boolean } = {}
): { cents: number | null; rows: number } {
  let total = 0;
  let count = 0;
  for (const row of rows) {
    if (row?.transaction_type !== type) continue;
    const cents = centsOf(row.amount);
    if (cents === null) return { cents: null, rows: count };
    if (options.requirePositive && cents < 0) return { cents: null, rows: count };
    total += cents;
    count += 1;
  }
  return { cents: total, rows: count };
}

/**
 * The five requested figures plus the cancellation-credit row.
 *
 * `transactions === null` means the wallet was never read (still loading or
 * failed) — every figure is unknown, including total earnings. An empty array
 * means a successful read with no rows: that week genuinely has €0.00.
 */
export function buildEarningsSummary(
  transactions: readonly EarningsTransactionLike[] | null | undefined,
  weekStartMs: number
): EarningsSummary {
  const { start, end } = weekRange(weekStartMs);
  const loaded = Array.isArray(transactions);
  const rows = loaded ? transactionsInWeek(transactions, weekStartMs) : [];

  const earnings = loaded
    ? sumByType(rows, 'ESCROW_RELEASE', { requirePositive: true })
    : { cents: null, rows: 0 };
  const credits = loaded
    ? sumByType(rows, 'CANCELLATION_COMPENSATION', { requirePositive: true })
    : { cents: null, rows: 0 };

  const figures: EarningsFigure[] = [
    // Known: the type is unambiguous and every row summed.
    { key: 'total_earnings', cents: earnings.cents, rows: earnings.rows },
    { key: 'cancellation_credits', cents: credits.cents, rows: credits.rows },
    // Unknown by construction — no transaction type exists for these.
    { key: 'penalty_deductions', cents: null, rows: 0 },
    { key: 'refunds', cents: null, rows: 0 },
    { key: 'platform_commission', cents: null, rows: 0 },
    { key: 'vat', cents: null, rows: 0 },
  ];

  return {
    weekStartMs,
    weekEndMs: end,
    figures,
    emptyWeek: loaded && rows.length === 0,
    weekRows: rows.length,
  };
}

/** The figure the headline uses, or null while it is unknown. */
export function totalEarningsCents(summary: EarningsSummary | null): number | null {
  if (!summary) return null;
  return summary.figures.find((figure) => figure.key === 'total_earnings')?.cents ?? null;
}

/** `€12.34`, or `—` for an unknown figure. Never `€0.00` for unknown. */
export function formatEarnings(cents: number | null): string {
  if (cents === null) return '—';
  const negative = cents < 0;
  const abs = Math.abs(cents) / 100;
  return `${negative ? '-' : ''}€${abs.toFixed(2)}`;
}
