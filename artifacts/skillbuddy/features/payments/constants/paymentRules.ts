/**
 * Payment rules — THE one constants file for the payment UI.
 *
 * Everything that a product owner may want to change (eligibility thresholds,
 * the 10-minute payment window, VAT, fees, points, the cancellation fee) lives
 * here and nowhere else. The screens and the service import these values so the
 * UI, the maths and the mock backend can never disagree.
 *
 * The API layer that replaces services/paymentsService must keep reading the
 * SAME constants: when the backend starts sending its own fee/VAT values, this
 * file becomes the documented default the server overrides.
 */

/** The client must pay within 10 minutes of accepting a bid. */
export const PAYMENT_WINDOW_MINUTES = 10;
export const PAYMENT_WINDOW_MS = PAYMENT_WINDOW_MINUTES * 60_000;

/** Pay Later needs at least this many completed tasks (>= 20). */
export const PAY_LATER_MIN_COMPLETED_TASKS = 20;

/** Instalments need this many completed tasks AND a bill strictly above the cap. */
export const INSTALMENTS_MIN_COMPLETED_TASKS = 20;
export const INSTALMENTS_MIN_BILL_EUR = 100;

/** Pay Later is due this many days after the order. */
export const PAY_LATER_DUE_DAYS = 30;

/** Instalments: 3 monthly payments (today, +1 month, +2 months). */
export const INSTALMENT_COUNT = 3;

/** VAT included in the bid price (the bid is the final total). */
export const VAT_RATE = 0.24;

/** Platform fee, shown struck through on the client's summary (pays nothing extra). */
export const PLATFORM_FEE_CENTS = 99;

/** SkillBuddy's commission, deducted from the provider's payout. */
export const COMMISSION_RATE = 0.05;

/** Loyalty: €1 spent = 0.1 credit point (so €30 = 3 points). */
export const POINTS_PER_EUR = 0.1;
/** 1 credit point = €0.10, i.e. 10 cents. */
export const POINT_VALUE_CENTS = 10;

/** Cancellation: minimum fee, charged after the free window. */
export const CANCELLATION_FEE_CENTS = 500;
/** The free window: cancelling within 1 hour of confirmation costs nothing. */
export const CANCELLATION_FREE_WINDOW_HOURS = 1;

/** Provider "I have arrived": the client has 5 minutes to respond. */
export const ARRIVAL_RESPONSE_MINUTES = 5;
export const ARRIVAL_RESPONSE_MS = ARRIVAL_RESPONSE_MINUTES * 60_000;

/**
 * TEMPORARY (remove at API integration): renders the collapsible "Test controls"
 * panel at the bottom of the Payment screen, which switches the mock stats,
 * saved cards, credit balance, payment result and timer.
 */
export const PAYMENT_MOCK_CONTROLS_ENABLED = false;

/**
 * Platform gating for the wallet buttons. It is NOT enforced in the dummy UI
 * (both rows are shown so the design can be reviewed on one device) — at API
 * time Google Pay is offered on Android only and Apple Pay on iOS only, which
 * is exactly what these values are for.
 */
export const PLATFORM_GATING = {
  googlePay: 'android',
  applePay: 'ios',
} as const;

/**
 * Master switch for the payment UI entry points (accept-bid hand-off, the
 * Post-a-Job card gate and every /payment* route).
 *
 * OFF: the screens in features/payments still read from services/paymentsService,
 * which is a LOCAL MOCK (every call carries a `TODO API:` line) — no
 * payment-methods, cards, receipt or intent-confirmation endpoint is deployed.
 * Rendering it would invent a job, a saved card and a successful charge, so the
 * routes show an honest "not available yet" state and accepting a bid returns to
 * Job Details, where the real POST /jobs/{id}/confirm-payment action lives.
 */
export const PAYMENT_UI_ENABLED = false;

/** Mock job id: `/job/pay-demo` renders the Short Listed demo details. */
export const MOCK_PAYMENT_JOB_ID = 'pay-demo';

/** The job id the payment screens fall back to when none is supplied. */
export const DEMO_PAYMENT_JOB_ID = MOCK_PAYMENT_JOB_ID;

/** True for the demo job that renders the Short Listed payment details. */
export function isMockPaymentJobId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id === MOCK_PAYMENT_JOB_ID;
}
