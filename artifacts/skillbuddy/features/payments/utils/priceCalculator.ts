/**
 * priceCalculator.ts — ALL payment maths, in integer cents, in one file.
 *
 * The bid price is the FINAL total the client pays. VAT and the platform fee are
 * shown for transparency only, so:
 *
 *   Bidding Price      €30.00   (the bid, always the total)
 *   Before VAT         €24.19   = bid / 1.24
 *   VAT (24%)           €5.81   = bid − before VAT
 *   Platform Fee        €0.99   struck through ("Discount") — the client pays nothing extra
 *   Total Order Value  €30.00   = the bid, always
 *
 * Provider side (same bid):
 *
 *   Bidding Price      €30.00
 *   Before VAT         €24.19
 *   VAT (24%)           €5.81
 *   Platform Fee       −€0.99
 *   Commission (5%)    −€1.50
 *   Payout             €27.51   = bid − platform fee − commission
 *
 * NOTE: the specification document's example prints a payout of €27.6, but
 * 30 − 0.99 − 1.50 = 27.51. The FORMULA is implemented here (27.51); the
 * discrepancy is reported to the product owner rather than hardcoded.
 *
 * Pure: no React, no i18n, no Date.now() inside the maths (the caller passes
 * `nowMs`), so every rule is unit-testable.
 */

import {
  COMMISSION_RATE,
  INSTALMENT_COUNT,
  INSTALMENTS_MIN_BILL_EUR,
  INSTALMENTS_MIN_COMPLETED_TASKS,
  PAY_LATER_DUE_DAYS,
  PAY_LATER_MIN_COMPLETED_TASKS,
  PLATFORM_FEE_CENTS,
  POINTS_PER_EUR,
  POINT_VALUE_CENTS,
  VAT_RATE,
} from '../constants/paymentRules';
import type {
  ClientOrderSummary,
  ClientStats,
  Eligibility,
  InstalmentRow,
  PlanOption,
  PlanSchedule,
  ProviderPayout,
  SummaryLine,
} from '../types';

export type PaymentPlan = 'pay_now' | 'pay_later' | 'instalments';

/* ── Formatting ───────────────────────────────────────────────────────────── */

/**
 * Integer cents as the app's euro text: `€30.00`.
 *
 * Always exactly two decimals and a comma-free decimal point, matching the
 * specification's examples. Negative amounts render as `−€0.99` (with a real
 * minus sign, not a hyphen) so a deduction is unmistakable.
 */
export function formatEur(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const absolute = Math.abs(safe);
  const euros = Math.floor(absolute / 100);
  const rest = String(absolute % 100).padStart(2, '0');
  return `${safe < 0 ? '−' : ''}€${euros}.${rest}`;
}

/** `€30.00` → 3000. Accepts a number of euros as well, for mock data. */
export function eurosToCents(euros: number): number {
  if (!Number.isFinite(euros)) return 0;
  return Math.round(euros * 100);
}

/** Cents → euros, exact at 2 decimals (for text inputs / mock stats). */
export function centsToEuros(cents: number): number {
  return Math.round(cents) / 100;
}

/* ── Client order summary ─────────────────────────────────────────────────── */

/**
 * The client's transparency breakdown. The total is ALWAYS the bid: the client
 * pays nothing on top of the accepted offer, and the platform fee is a
 * discounted line, not a charge.
 */
export function buildClientOrderSummary(bidCents: number): ClientOrderSummary {
  const bid = Math.max(0, Math.round(bidCents));
  // VAT is INCLUDED in the bid: before-VAT is the bid divided by (1 + rate).
  const beforeVatCents = Math.round(bid / (1 + VAT_RATE));
  const vatCents = bid - beforeVatCents;

  const lines: SummaryLine[] = [
    { labelKey: 'pay_sum_price', amountCents: bid },
    { labelKey: 'pay_sum_before_vat', amountCents: beforeVatCents },
    { labelKey: 'pay_sum_vat', amountCents: vatCents },
    { labelKey: 'pay_sum_platform', amountCents: PLATFORM_FEE_CENTS, struck: true },
    { labelKey: 'pay_sum_total', amountCents: bid },
  ];

  return {
    bidCents: bid,
    beforeVatCents,
    vatCents,
    platformFeeCents: PLATFORM_FEE_CENTS,
    totalCents: bid,
    creditPointsEarned: creditPointsFor(bid),
    lines,
  };
}

/* ── Provider payout ──────────────────────────────────────────────────────── */

/**
 * The provider's breakdown for an accepted bid. The payout is computed from the
 * formula — `bid − platform fee − commission` — never hardcoded.
 */
export function buildProviderPayout(bidCents: number): ProviderPayout {
  const bid = Math.max(0, Math.round(bidCents));
  const beforeVatCents = Math.round(bid / (1 + VAT_RATE));
  const vatCents = bid - beforeVatCents;
  const commissionCents = Math.round(bid * COMMISSION_RATE);
  const payoutCents = bid - PLATFORM_FEE_CENTS - commissionCents;

  const lines: SummaryLine[] = [
    { labelKey: 'pay_sum_price', amountCents: bid },
    { labelKey: 'pay_sum_before_vat', amountCents: beforeVatCents },
    { labelKey: 'pay_sum_vat', amountCents: vatCents },
    { labelKey: 'pay_sum_platform', amountCents: PLATFORM_FEE_CENTS, negative: true },
    { labelKey: 'pay_sum_commission', amountCents: commissionCents, negative: true },
    { labelKey: 'pay_sum_payout', amountCents: payoutCents },
  ];

  return {
    bidCents: bid,
    beforeVatCents,
    vatCents,
    platformFeeCents: PLATFORM_FEE_CENTS,
    commissionCents,
    payoutCents,
    lines,
  };
}

/* ── Credit points ────────────────────────────────────────────────────────── */

/** Points earned by spending this amount (€30 → 3 points), one decimal at most. */
export function creditPointsFor(bidCents: number): number {
  const euros = Math.max(0, bidCents) / 100;
  return Math.round(euros * POINTS_PER_EUR * 10) / 10;
}

/** A points balance in cents (1 point = €0.10). */
export function creditPointsToCents(points: number): number {
  if (!Number.isFinite(points)) return 0;
  return Math.round(points) * POINT_VALUE_CENTS;
}

/** How many whole points this amount costs (rounded UP, so the client is covered). */
export function centsToCreditPoints(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Math.ceil(Math.round(cents) / POINT_VALUE_CENTS);
}

/** True when the balance covers the total exactly or with change. */
export function canPayWithCredits(balancePoints: number, totalCents: number): boolean {
  return creditPointsToCents(balancePoints) >= Math.round(totalCents);
}

/* ── Plan eligibility ─────────────────────────────────────────────────────── */

/**
 * Which plans this client may choose.
 *
 *   pay_now      always available, to every client, at any time.
 *   pay_later    >= 20 completed tasks.
 *   instalments  >= 20 completed tasks AND a bill strictly above €100.
 *
 * A bill of exactly €100 does NOT qualify (the rule is "over €100").
 */
export function evaluatePlans(stats: ClientStats): Eligibility {
  const completed = Math.max(0, Math.floor(stats.completedTasks || 0));
  const billCents = Math.max(0, Math.round(stats.billCents || 0));

  const payNow: PlanOption = { plan: 'pay_now', available: true, reasonKey: null };

  const laterOk = completed >= PAY_LATER_MIN_COMPLETED_TASKS;
  const payLater: PlanOption = {
    plan: 'pay_later',
    available: laterOk,
    reasonKey: laterOk ? null : 'pay_plan_na_pay_later',
  };

  const billOk = billCents > INSTALMENTS_MIN_BILL_EUR * 100;
  const instalmentsOk = completed >= INSTALMENTS_MIN_COMPLETED_TASKS && billOk;
  const instalments: PlanOption = {
    plan: 'instalments',
    available: instalmentsOk,
    reasonKey: instalmentsOk ? null : 'pay_plan_na_instalments',
  };

  return {
    stats: { completedTasks: completed, billCents },
    payNow,
    payLater,
    instalments,
  };
}

/** The plan option for one plan id (never null: the map is total). */
export function planOption(eligibility: Eligibility, plan: PaymentPlan): PlanOption {
  if (plan === 'pay_later') return eligibility.payLater;
  if (plan === 'instalments') return eligibility.instalments;
  return eligibility.payNow;
}

/* ── Dates ────────────────────────────────────────────────────────────────── */

/**
 * Add whole months to an epoch timestamp, clamped to the last day of the target
 * month (31 Jan + 1 month → 28/29 Feb), so a schedule never silently rolls into
 * the month after next.
 */
export function addMonths(fromMs: number, months: number): number {
  const source = new Date(fromMs);
  const year = source.getFullYear();
  const month = source.getMonth() + months;
  const day = source.getDate();
  const lastDayOfTarget = new Date(year, month + 1, 0).getDate();
  const target = new Date(year, month, Math.min(day, lastDayOfTarget), 12, 0, 0, 0);
  return target.getTime();
}

/** Add whole days (calendar days at midday, immune to DST hour shifts). */
export function addDays(fromMs: number, days: number): number {
  const source = new Date(fromMs);
  source.setDate(source.getDate() + days);
  source.setHours(12, 0, 0, 0);
  return source.getTime();
}

/** Epoch ms → `YYYY-MM-DD` (the shape the mock service and receipts use). */
export function toIsoDate(ms: number): string {
  const date = new Date(ms);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** `YYYY-MM-DD` → `DD.MM.YYYY` (locale-neutral numeric display). */
export function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return iso ?? '';
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/* ── Schedule ─────────────────────────────────────────────────────────────── */

/**
 * Split an amount into `count` payments: every instalment carries the rounded
 * share, and the LAST one absorbs the remainder, so the rows always add up to
 * the total to the cent.
 */
export function splitIntoInstalments(
  totalCents: number,
  count: number = INSTALMENT_COUNT
): number[] {
  const total = Math.max(0, Math.round(totalCents));
  const parts = Math.max(1, Math.floor(count));
  const base = Math.floor(total / parts);
  const amounts = new Array<number>(parts).fill(base);
  amounts[parts - 1] = total - base * (parts - 1);
  return amounts;
}

/** The instalment schedule: today, +1 month, +2 months (unless the bill is 0). */
export function buildInstalmentSchedule(totalCents: number, nowMs: number): InstalmentRow[] {
  return splitIntoInstalments(totalCents).map((amountCents, index) => ({
    index: index + 1,
    amountCents,
    dueDateIso: toIsoDate(addMonths(nowMs, index)),
  }));
}

/** The dates/schedule a plan implies; Pay Now has none. */
export function buildPlanSchedule(
  plan: PaymentPlan,
  totalCents: number,
  nowMs: number
): PlanSchedule {
  if (plan === 'pay_later') {
    return { dueDateIso: toIsoDate(addDays(nowMs, PAY_LATER_DUE_DAYS)), instalments: null };
  }
  if (plan === 'instalments') {
    return { dueDateIso: toIsoDate(nowMs), instalments: buildInstalmentSchedule(totalCents, nowMs) };
  }
  return { dueDateIso: null, instalments: null };
}

/** What the sticky CTA charges NOW for this plan (instalments charge the first only). */
export function amountDueNowCents(plan: PaymentPlan, totalCents: number): number {
  if (plan === 'pay_later') return 0;
  if (plan === 'instalments') return splitIntoInstalments(totalCents)[0] ?? totalCents;
  return Math.round(totalCents);
}
