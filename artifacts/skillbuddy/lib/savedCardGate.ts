/**
 * savedCardGate.ts — "a saved card is required to place a job".
 *
 * There is NO saved-card / payment-method endpoint in openapi.json (the only
 * PaymentMethod enum is the plan: PAY_NOW / PAY_LATER / INSTALLMENTS /
 * CREDIT_POINTS). The app's payment screens therefore use their existing local
 * card store; this gate reads the SAME source through the caller, so adding a
 * card in the flow is immediately reflected.
 *
 * Enforcement must also exist on the server (POST /jobs) — listed in the
 * handover as a gap, because a client-side gate is not a guarantee.
 */

export interface JobSubmitGate {
  blocked: boolean;
  code: 'OK' | 'NO_SAVED_CARD';
}

/** Pure decision; the screen passes the real card state it already renders. */
export function evaluateJobSubmitGate(hasSavedCard: boolean): JobSubmitGate {
  return hasSavedCard ? { blocked: false, code: 'OK' } : { blocked: true, code: 'NO_SAVED_CARD' };
}

/** The step the user returns to after adding the card (form state preserved). */
export const RETURN_TO_STEP = 'review';

/** Message keys the gate surfaces, so no screen hard-codes English. */
export const CARD_GATE_KEYS = {
  title: 'postJob.cardGateTitle',
  body: 'postJob.cardGateBody',
  addCard: 'postJob.cardGateAdd',
  cancel: 'common.cancel',
} as const;
