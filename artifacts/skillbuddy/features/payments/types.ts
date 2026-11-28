/**
 * Payment domain types.
 *
 * These are the shapes the screens render and the service returns. They are
 * deliberately API-shaped: when the real endpoints arrive, each service
 * function maps its response onto these objects and nothing in the UI changes.
 */

import type { PaymentPlan } from './utils/priceCalculator';

/** The three plans, in the order the Payment screen shows them. */
export type { PaymentPlan };

export type PaymentMethodKind =
  | 'card'
  | 'google_pay'
  | 'apple_pay'
  | 'bank_transfer'
  | 'credit_points';

export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'discover' | 'unknown';

/**
 * A SAVED card. Only the brand, the last four digits and the expiry are ever
 * held — a full card number never leaves the entry form (PCI DSS); see
 * utils/cardValidation and components/PayCardForm.
 */
export interface SavedCard {
  id: string;
  brand: CardBrand;
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  isDefault: boolean;
  /** Cardholder name as entered; shown on the receipt, never the PAN. */
  holderName: string;
}

/** A card entered for THIS payment but not (yet) saved to the account. */
export interface StagedCard extends Omit<SavedCard, 'isDefault'> {
  /** The client ticked "Save this card for future use". */
  save: boolean;
}

export interface CreditBalance {
  points: number;
}

export interface PaymentJobSummary {
  id: string;
  /** Translation key for the service title (never a hardcoded sentence). */
  serviceTitleKey: string;
  providerName: string;
  providerAvatarUrl: string | null;
  providerRating: number | null;
  /** ISO date of the booking (YYYY-MM-DD). */
  dateIso: string;
  /** The chosen slot, e.g. "10:00–12:00" (digits only, no words). */
  timeSlot: string;
  /** Mock street address — an address is data, so it is not translated. */
  addressLine: string;
  /** The accepted bid: the FINAL total the client pays, in cents. */
  bidCents: number;
}

export interface PaymentContext {
  job: PaymentJobSummary;
  /** Absolute deadline for the 10-minute window (epoch ms). */
  expiresAtMs: number;
  /** Job status as the payment flow sees it. */
  status: PaymentJobStatus;
  currency: 'EUR';
}

export type PaymentJobStatus = 'short_listed' | 'task_assigned' | 'expired';

/** Client statistics that decide plan eligibility. */
export interface ClientStats {
  completedTasks: number;
  /** Size of this order, in cents (the accepted bid). */
  billCents: number;
}

export type PlanLockReason = 'pay_plan_na_pay_later' | 'pay_plan_na_instalments' | null;

export interface PlanOption {
  plan: PaymentPlan;
  available: boolean;
  /** null when available; otherwise the exact translation key of the message. */
  reasonKey: PlanLockReason;
}

export interface Eligibility {
  stats: ClientStats;
  payNow: PlanOption;
  payLater: PlanOption;
  instalments: PlanOption;
}

/** One row of the client's order summary. */
export interface SummaryLine {
  labelKey: string;
  amountCents: number;
  /** Struck through + a Discount tag (the platform fee the client does not pay). */
  struck?: boolean;
  /** Rendered as a deduction (−€0.99) instead of a charge. */
  negative?: boolean;
}

export interface ClientOrderSummary {
  bidCents: number;
  beforeVatCents: number;
  vatCents: number;
  platformFeeCents: number;
  totalCents: number;
  creditPointsEarned: number;
  lines: SummaryLine[];
}

export interface ProviderPayout {
  bidCents: number;
  beforeVatCents: number;
  vatCents: number;
  platformFeeCents: number;
  commissionCents: number;
  payoutCents: number;
  lines: SummaryLine[];
}

export interface InstalmentRow {
  index: number;
  amountCents: number;
  /** ISO date (YYYY-MM-DD). */
  dueDateIso: string;
}

/** The dates/schedule the chosen plan implies. */
export interface PlanSchedule {
  dueDateIso: string | null;
  instalments: InstalmentRow[] | null;
}

export interface CreatePaymentRequest {
  jobId: string;
  plan: PaymentPlan;
  method: PaymentMethodKind;
  /** A saved card's id (method 'card' / 'bank_transfer'). */
  savedCardId: string | null;
  /** A card staged for this payment only (method 'card'). */
  stagedCardId: string | null;
  /** Ticked "Save this card for future use" (staged cards only). */
  saveCard: boolean;
  amountCents: number;
}

export interface PaymentReceipt {
  transactionId: string;
  jobId: string;
  paidAtMs: number;
  plan: PaymentPlan;
  method: PaymentMethodKind;
  /** Brand + last four only — never a PAN. */
  methodLabel: string;
  cardLast4: string | null;
  order: ClientOrderSummary;
  schedule: PlanSchedule;
  creditPointsEarned: number;
  jobStatus: 'task_assigned';
}

export type PaymentFailureReason = 'card' | 'bank' | 'generic';

export type PaymentOutcome =
  | { status: 'succeeded'; receipt: PaymentReceipt }
  | { status: 'failed'; reason: PaymentFailureReason }
  | { status: 'expired' };

export interface CancellationQuote {
  feeCents: number;
  /** True while still inside the 1-hour free window (no fee charged). */
  freeWindow: boolean;
  /** What is returned to the client after the fee. */
  refundCents: number;
  paidCents: number;
}

export interface ArrivalState {
  jobId: string;
  arrivedAtMs: number;
  /** The client's 5-minute response window closes here. */
  responseDeadlineMs: number;
  /** True once the provider may cancel (the client did not respond in time). */
  cancelEnabled: boolean;
}

/**
 * TEMPORARY test state (mock only). Removed when the API is connected.
 */
export interface MockControls {
  completedTasks: number;
  billCents: number;
  /** How many mock saved cards the "saved cards" control represents. */
  savedCards: 'none' | 'one';
  creditPoints: number;
  nextResult: 'success' | 'fail';
  paymentWindowMs: number;
}
