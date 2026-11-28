/**
 * cancellationFee.ts — the client's cancellation-fee notice, pure and testable.
 *
 * PRODUCT RULE (owner's instruction, replacing Dev Modules 4B's 3-hour rule):
 *   time until the job starts  >= 24h  → no fee
 *   time until the job starts  <  24h  → €5
 *   time until the job starts  <  12h  → €10
 * Boundaries are strict: exactly 24h has no fee, exactly 12h is the €5 tier.
 *
 * THE BACKEND DECIDES THE CHARGE. GET /api/v1/jobs/{id}/cancellation-quote is
 * the authoritative source and is preferred whenever it answers: its `amount`
 * and `charge_type` are displayed verbatim. The local table below is used only
 * when the quote is unavailable, is labelled as an estimate in the UI, and also
 * decides which of the two notices to word. A wrong phone clock can therefore
 * never silently invent a charge — after cancelling the UI reports what the
 * backend says was charged (`cancellation_fee_charged`).
 */

/** One local tier: below `belowHours` the fee is `amountCents`. */
export interface CancellationFeeTier {
  id: 'under_12h' | 'under_24h';
  belowHours: number;
  amountCents: number;
}

/**
 * The two thresholds in ONE place (hours, then money). Ordered narrowest first
 * so the first match wins.
 */
export const CANCELLATION_FEE_CONFIG = {
  tiers: [
    { id: 'under_12h', belowHours: 12, amountCents: 1000 },
    { id: 'under_24h', belowHours: 24, amountCents: 500 },
  ] as CancellationFeeTier[],
} as const;

export type CancellationQuoteLike = {
  charge_type?: string | null;
  amount?: string | number | null;
  amount_due?: string | number | null;
  requires_acknowledgement?: boolean | null;
};

export interface CancellationNotice {
  /** Cents to show, or null when there is no notice to show. */
  amountCents: number | null;
  /** Where the amount came from: the API, the local table, or nowhere. */
  source: 'backend' | 'estimate' | 'none';
  /** The backend's charge type when it answered. */
  chargeType: string | null;
  /** True when the backend asked the client to acknowledge the charge. */
  requiresAcknowledgement: boolean;
  /** The local tier that matched, when the estimate is used. */
  tier: CancellationFeeTier | null;
}

const NONE_NOTICE: CancellationNotice = {
  amountCents: null,
  source: 'none',
  chargeType: null,
  requiresAcknowledgement: false,
  tier: null,
};

/** Decimal string/number → integer cents, or null when unreadable. */
export function toCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/**
 * Hours until the job starts, from ABSOLUTE timestamps. Returns null when the
 * start is unknown or unparseable, and a negative number once it has started.
 */
export function hoursUntilStart(
  startIso: string | null | undefined,
  nowMs: number
): number | null {
  if (!startIso) return null;
  const startMs = Date.parse(startIso);
  if (!Number.isFinite(startMs)) return null;
  return (startMs - nowMs) / 3_600_000;
}

/** The local tier for a number of hours left, or null (no fee / already started). */
export function localCancellationFee(hoursLeft: number | null): CancellationFeeTier | null {
  if (hoursLeft === null || !Number.isFinite(hoursLeft)) return null;
  if (hoursLeft < 0) return null; // already started: the backend's penalty applies
  for (const tier of CANCELLATION_FEE_CONFIG.tiers) {
    if (hoursLeft < tier.belowHours) return tier;
  }
  return null;
}

/**
 * Resolve what the notice should say.
 *
 * Priority: a real backend quote > the local table > nothing. A quote with
 * charge_type NONE means the backend will not charge, even when the local clock
 * says otherwise — the backend wins.
 */
export function resolveCancellationNotice(input: {
  quote?: CancellationQuoteLike | null;
  hoursLeft: number | null;
}): CancellationNotice {
  const { quote, hoursLeft } = input;

  if (quote) {
    const chargeType = typeof quote.charge_type === 'string' ? quote.charge_type : null;
    const amount =
      toCents(quote.amount) ?? toCents(quote.amount_due);
    if (chargeType === 'NONE' || amount === null || amount <= 0) {
      return {
        ...NONE_NOTICE,
        source: 'backend',
        chargeType,
        requiresAcknowledgement: quote.requires_acknowledgement === true,
      };
    }
    return {
      amountCents: amount,
      source: 'backend',
      chargeType,
      requiresAcknowledgement: quote.requires_acknowledgement === true,
      tier: null,
    };
  }

  const tier = localCancellationFee(hoursLeft);
  if (!tier) return NONE_NOTICE;
  return {
    amountCents: tier.amountCents,
    source: 'estimate',
    chargeType: 'CANCELLATION_FEE',
    requiresAcknowledgement: true,
    tier,
  };
}

/** €5 → "€5.00" (the app's EUR format, without importing a screen helper). */
export function formatFeeEur(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}
