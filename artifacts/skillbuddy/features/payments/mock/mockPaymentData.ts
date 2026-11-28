/**
 * mockPaymentData.ts — the mutable mock "database" behind the payment UI.
 *
 * TEMPORARY. Every value here is invented: there is no payment endpoint yet, so
 * the service layer resolves from this module. The screens never import it —
 * they call services/paymentsService — which is what makes swapping the mock for
 * the real API a single-file change.
 *
 * State lives in module memory (not AsyncStorage on purpose): a reload resets the
 * demo, and no card data is ever written to the device.
 */

import { PAYMENT_WINDOW_MS } from '../constants/paymentRules';
import type { ArrivalState, PaymentReceipt, SavedCard, StagedCard } from '../types';
import { MOCK_CARDS, MOCK_CREDIT_POINTS } from './mockPaymentFixtures';

/** A short-list payment record: the state the UI reads for one job. */
export interface JobPaymentRecord {
  jobId: string;
  status: 'short_listed' | 'task_assigned' | 'expired';
  /** Absolute deadline of the 10-minute window (epoch ms). */
  expiresAtMs: number;
  /** When the order was confirmed — the 1-hour free cancellation window starts here. */
  confirmedAtMs: number;
  transactionId: string | null;
}

/**
 * The mutable mock "database". It is exported ONLY for the service; nothing in
 * components/ or screens/ imports it.
 */
export const mockDb = {
  /** Completed tasks of the signed-in client (test control). */
  completedTasks: 3,
  /** The accepted bid, in cents (test control: €30 / €150). */
  billCents: 3000,
  /** Credit points balance (test control: 50 / 500). */
  creditPoints: MOCK_CREDIT_POINTS,
  /** What the next createPayment resolves to (test control). */
  nextResult: 'success' as 'success' | 'fail',
  /** The payment window for NEW records (test control: 10:00 / 0:15). */
  paymentWindowMs: PAYMENT_WINDOW_MS,
  /** How many mock saved cards exist (test control: none / one). */
  savedCardsMode: 'none' as 'none' | 'one',

  savedCards: [...MOCK_CARDS] as SavedCard[],
  stagedCards: new Map<string, StagedCard>(),
  records: new Map<string, JobPaymentRecord>(),
  receipts: new Map<string, PaymentReceipt>(),
  arrivals: new Map<string, ArrivalState>(),
  /** Mock notification log — proves the "provider arrived" message was "sent". */
  notifications: [] as { titleKey: string; jobId: string; atMs: number }[],
  sequence: 0,
};

/** The demo job id used when a screen is opened without a real job context. */
export const DEMO_JOB_ID = 'pay-demo';
