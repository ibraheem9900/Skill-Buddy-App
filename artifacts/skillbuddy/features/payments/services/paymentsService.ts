/**
 * paymentsService.ts — THE ONLY data boundary of the payment feature.
 *
 * Every screen and component in features/payments calls these functions and
 * nothing else. Today each one resolves from the mock fixtures after a short
 * fake delay; when the backend is ready, ONLY THIS FILE CHANGES: each function's
 * body becomes a request, its return shape stays exactly what the screens
 * already render. Every function carries a `TODO API:` line naming the planned
 * endpoint.
 *
 * Rules this file enforces (they survive the swap):
 *   • the bid price IS the final total — no extra client charge is computed here;
 *   • a full card number never enters this layer (only brand + last four);
 *   • money is integer cents, end to end;
 *   • the payment window is an absolute deadline, never a tick counter.
 */

import {
  ARRIVAL_RESPONSE_MS,
  CANCELLATION_FEE_CENTS,
  CANCELLATION_FREE_WINDOW_HOURS,
  INSTALMENTS_MIN_BILL_EUR,
  PAYMENT_WINDOW_MS,
  PLATFORM_FEE_CENTS,
} from '../constants/paymentRules';
import { mockDb, DEMO_JOB_ID, type JobPaymentRecord } from '../mock/mockPaymentData';
import { MOCK_CARDS, mockJobSummary } from '../mock/mockPaymentFixtures';
import type {
  ArrivalState,
  CancellationQuote,
  ClientStats,
  CreatePaymentRequest,
  CreditBalance,
  Eligibility,
  MockControls,
  PaymentContext,
  PaymentOutcome,
  PaymentReceipt,
  ProviderPayout,
  SavedCard,
  StagedCard,
} from '../types';
import {
  buildClientOrderSummary,
  buildPlanSchedule,
  buildProviderPayout,
  evaluatePlans,
} from '../utils/priceCalculator';
import { parseExpiry, type CardFormValues } from '../utils/cardValidation';
import { describeCard } from '@/lib/cardDisplay';

/** The fake network latency every mock call waits, so loading states are real. */
const FAKE_DELAY_MS = 320;

function wait(ms: number = FAKE_DELAY_MS): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ── Mock store plumbing (removed with the mock) ──────────────────────────── */

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A broken listener must never break a payment call.
    }
  });
}

/** Subscribe to any mock-state change (test panel, staged cards, statuses). */
export function subscribeMockPayments(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A stable id generator for the mock records (no crypto needed). */
function nextId(prefix: string): string {
  mockDb.sequence += 1;
  return `${prefix}-${mockDb.sequence}`;
}

/* ── Job payment records ──────────────────────────────────────────────────── */

function recordFor(jobId: string): JobPaymentRecord {
  const existing = mockDb.records.get(jobId);
  if (existing) return existing;

  const now = Date.now();
  const record: JobPaymentRecord = {
    jobId,
    status: 'short_listed',
    expiresAtMs: now + mockDb.paymentWindowMs,
    // The demo order was confirmed two hours ago, so the €5 cancellation fee is
    // already active (the first hour is free). See getCancellationQuote.
    confirmedAtMs: now - 2 * 60 * 60_000,
    transactionId: null,
  };
  mockDb.records.set(jobId, record);
  return record;
}

/* ── Context and eligibility ──────────────────────────────────────────────── */

/**
 * Everything the Payment screen needs about the order.
 * TODO API: GET /api/v1/payments/context/{job_id}
 */
export async function getPaymentContext(jobId?: string | null): Promise<PaymentContext> {
  await wait();
  const id = jobId && jobId.length > 0 ? jobId : DEMO_JOB_ID;
  const record = recordFor(id);
  return {
    job: mockJobSummary(mockDb.billCents, id),
    expiresAtMs: record.expiresAtMs,
    status: record.status,
    currency: 'EUR',
  };
}

/**
 * The client's plan eligibility.
 * TODO API: GET /api/v1/payments/eligibility
 */
export async function getEligibility(): Promise<Eligibility> {
  await wait();
  return evaluatePlans({ completedTasks: mockDb.completedTasks, billCents: mockDb.billCents });
}

/**
 * The client's statistics that drive eligibility.
 * TODO API: GET /api/v1/clients/me/stats
 */
export async function getClientStats(): Promise<ClientStats> {
  await wait();
  return { completedTasks: mockDb.completedTasks, billCents: mockDb.billCents };
}

/* ── Cards ────────────────────────────────────────────────────────────────── */

/**
 * The account's saved cards (brand + last four only).
 * TODO API: GET /api/v1/payments/cards
 */
export async function getSavedCards(): Promise<SavedCard[]> {
  await wait();
  return mockDb.savedCards.map((card) => ({ ...card }));
}

/**
 * Add a card to the account.
 * TODO API: POST /api/v1/payments/cards
 */
export async function addCard(input: {
  brand: SavedCard['brand'];
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  holderName: string;
}): Promise<SavedCard> {
  await wait();
  const card: SavedCard = {
    id: nextId('card'),
    brand: input.brand,
    last4: input.last4,
    expiryMonth: input.expiryMonth,
    expiryYear: input.expiryYear,
    holderName: input.holderName.trim().toUpperCase(),
    isDefault: mockDb.savedCards.length === 0,
  };
  mockDb.savedCards = [...mockDb.savedCards, card];
  mockDb.savedCardsMode = 'one';
  emit();
  return { ...card };
}

/**
 * Delete a saved card.
 * TODO API: DELETE /api/v1/payments/cards/{card_id}
 */
export async function deleteCard(cardId: string): Promise<void> {
  await wait();
  const removed = mockDb.savedCards.find((card) => card.id === cardId);
  mockDb.savedCards = mockDb.savedCards.filter((card) => card.id !== cardId);
  // Deleting the default promotes the first remaining card, so the list can
  // never be left without a default.
  if (removed?.isDefault && mockDb.savedCards.length > 0) {
    mockDb.savedCards = mockDb.savedCards.map((card, index) => ({
      ...card,
      isDefault: index === 0,
    }));
  }
  if (mockDb.savedCards.length === 0) mockDb.savedCardsMode = 'none';
  emit();
}

/**
 * Make one card the default.
 * TODO API: PUT /api/v1/payments/cards/{card_id}/default
 */
export async function setDefaultCard(cardId: string): Promise<void> {
  await wait();
  mockDb.savedCards = mockDb.savedCards.map((card) => ({
    ...card,
    isDefault: card.id === cardId,
  }));
  emit();
}

/**
 * True when the client has a card on file. The Post-a-Job gate reads THIS.
 * TODO API: GET /api/v1/payments/cards (length)
 */
export async function hasSavedCard(): Promise<boolean> {
  await wait(180);
  return mockDb.savedCards.length > 0;
}

/**
 * Enter a card for THIS payment only. The full number never reaches the service:
 * the form validates it and hands over brand + last four + expiry, which is all
 * anything downstream needs (PCI DSS).
 * TODO API: POST /api/v1/payments/cards/tokenize
 */
export async function stageNewCard(
  jobId: string,
  values: CardFormValues,
  meta: { brand: SavedCard['brand']; last4: string; save: boolean },
  nowMs: number = Date.now()
): Promise<StagedCard> {
  await wait(200);
  const expiry = parseExpiry(values.expiry);
  const card: StagedCard = {
    id: nextId('staged'),
    brand: meta.brand,
    last4: meta.last4,
    expiryMonth: expiry?.month ?? 1,
    expiryYear: expiry?.year ?? new Date(nowMs).getFullYear(),
    holderName: values.name.trim().toUpperCase(),
    save: meta.save,
  };
  mockDb.stagedCards.set(card.id, card);
  mockDb.stagedCards.set(`${jobId}:active`, card);
  emit();
  return { ...card };
}

/** The card staged for this job's payment, if any. */
export async function getStagedCard(jobId: string): Promise<StagedCard | null> {
  await wait(120);
  const card = mockDb.stagedCards.get(`${jobId}:active`);
  return card ? { ...card } : null;
}

/** Forget the staged card (used when the client picks another method). */
export async function clearStagedCard(jobId: string): Promise<void> {
  await wait(60);
  mockDb.stagedCards.delete(`${jobId}:active`);
  emit();
}

/* ── Credit points ────────────────────────────────────────────────────────── */

/**
 * The client's credit-point balance (1 point = €0.10).
 * TODO API: GET /api/v1/wallet/credit-points
 */
export async function getCreditBalance(): Promise<CreditBalance> {
  await wait();
  return { points: mockDb.creditPoints };
}

/* ── Payment ──────────────────────────────────────────────────────────────── */

/**
 * Charge the client.
 *
 * The mock resolves to success or failure from the test control, and to EXPIRED
 * when the absolute deadline has passed. A real implementation must treat the
 * window the same way: the SERVER decides expiry, this layer only reports it.
 * TODO API: POST /api/v1/payments
 */
export async function createPayment(request: CreatePaymentRequest): Promise<PaymentOutcome> {
  await wait(900); // long enough to see the three-dot processing screen
  const record = recordFor(request.jobId);

  // Idempotency: a second submit for a paid job returns the SAME receipt.
  if (record.status === 'task_assigned' && record.transactionId) {
    const existing = mockDb.receipts.get(record.transactionId);
    if (existing) return { status: 'succeeded', receipt: existing };
  }

  if (record.status !== 'task_assigned' && Date.now() >= record.expiresAtMs) {
    record.status = 'expired';
    emit();
    return { status: 'expired' };
  }

  if (mockDb.nextResult === 'fail') {
    return { status: 'failed', reason: request.method === 'bank_transfer' ? 'bank' : 'card' };
  }

  const now = Date.now();
  const order = buildClientOrderSummary(request.amountCents);

  // Save the new card ONLY when the client ticked the box and the payment succeeded.
  let cardLast4: string | null = null;
  let methodLabel = '';
  if (request.method === 'credit_points') {
    mockDb.creditPoints = Math.max(0, mockDb.creditPoints - Math.ceil(order.totalCents / 10));
    methodLabel = 'Credit points';
  } else if (request.method === 'google_pay') {
    methodLabel = 'Google Pay';
  } else if (request.method === 'apple_pay') {
    methodLabel = 'Apple Pay';
  } else if (request.method === 'bank_transfer') {
    const card = mockDb.savedCards.find((row) => row.id === request.savedCardId) ?? mockDb.savedCards[0];
    cardLast4 = card?.last4 ?? null;
    methodLabel = 'Bank Transfer';
  } else {
    const staged = request.stagedCardId ? mockDb.stagedCards.get(request.stagedCardId) : null;
    if (staged) {
      cardLast4 = staged.last4;
      // THE shared card description (brand + fully masked number).
      methodLabel = describeCard({ brand: staged.brand, last4: staged.last4 });
      if (request.saveCard && staged.save) {
        mockDb.savedCards = [
          ...mockDb.savedCards,
          {
            id: nextId('card'),
            brand: staged.brand,
            last4: staged.last4,
            expiryMonth: staged.expiryMonth,
            expiryYear: staged.expiryYear,
            holderName: staged.holderName,
            isDefault: mockDb.savedCards.length === 0,
          },
        ];
        mockDb.savedCardsMode = 'one';
      }
      mockDb.stagedCards.delete(`${request.jobId}:active`);
    } else {
      const card =
        mockDb.savedCards.find((row) => row.id === request.savedCardId) ?? mockDb.savedCards[0];
      cardLast4 = card?.last4 ?? null;
      methodLabel = card ? describeCard({ brand: card.brand, last4: card.last4 }) : 'Card';
    }
  }

  const transactionId = `SB-${now.toString(36).toUpperCase()}-${String(mockDb.sequence + 1).padStart(3, '0')}`;
  const receipt: PaymentReceipt = {
    transactionId,
    jobId: request.jobId,
    paidAtMs: now,
    plan: request.plan,
    method: request.method,
    methodLabel,
    cardLast4,
    order,
    schedule: buildPlanSchedule(request.plan, order.totalCents, now),
    creditPointsEarned: order.creditPointsEarned,
    jobStatus: 'task_assigned',
  };

  mockDb.receipts.set(transactionId, receipt);
  record.status = 'task_assigned';
  record.transactionId = transactionId;
  emit();
  return { status: 'succeeded', receipt };
}

/**
 * The status of a transaction (polled by the processing screen in the real world).
 * TODO API: GET /api/v1/payments/{transaction_id}
 */
export async function getPaymentStatus(transactionId: string): Promise<PaymentOutcome | null> {
  await wait(150);
  const receipt = mockDb.receipts.get(transactionId);
  return receipt ? { status: 'succeeded', receipt } : null;
}

/**
 * The stored receipt for a transaction.
 * TODO API: GET /api/v1/payments/{transaction_id}/receipt
 */
export async function getReceipt(transactionId: string): Promise<PaymentReceipt | null> {
  await wait(150);
  const receipt = mockDb.receipts.get(transactionId);
  return receipt ? { ...receipt } : null;
}

/**
 * The job's payment status (Short Listed → Task Assigned / Expired).
 * TODO API: GET /api/v1/jobs/{job_id}/payment-status
 */
export async function getJobPaymentStatus(
  jobId: string
): Promise<{ status: PaymentContext['status']; expiresAtMs: number }> {
  await wait(120);
  const record = recordFor(jobId);
  return { status: record.status, expiresAtMs: record.expiresAtMs };
}

/**
 * Repost a job whose payment window expired.
 * TODO API: POST /api/v1/jobs/{job_id}/repost
 */
export async function requestRepostJob(jobId: string): Promise<{ jobId: string; draftId: string }> {
  await wait(500);
  return { jobId, draftId: `draft-${jobId}` };
}

/* ── Cancellation ─────────────────────────────────────────────────────────── */

/**
 * What cancelling would cost right now: the minimum €5 is charged only after the
 * first hour from order confirmation; the rest of the paid amount is returned.
 * TODO API: GET /api/v1/jobs/{job_id}/cancellation-quote
 */
export async function getCancellationQuote(jobId: string): Promise<CancellationQuote> {
  await wait(200);
  const record = recordFor(jobId);
  const hoursSince = (Date.now() - record.confirmedAtMs) / 3_600_000;
  const freeWindow = hoursSince < CANCELLATION_FREE_WINDOW_HOURS;
  const paidCents = mockDb.receipts.get(record.transactionId ?? '')?.order.totalCents ?? mockDb.billCents;
  const feeCents = freeWindow ? 0 : CANCELLATION_FEE_CENTS;
  return { feeCents, freeWindow, refundCents: Math.max(0, paidCents - feeCents), paidCents };
}

/**
 * Cancel the job and charge the fee.
 * TODO API: POST /api/v1/jobs/{job_id}/cancel
 */
export async function cancelJobWithFee(
  jobId: string,
  _reason?: string
): Promise<{ ok: true; quote: CancellationQuote }> {
  await wait(600);
  const quote = await getCancellationQuote(jobId);
  const record = recordFor(jobId);
  record.status = 'expired';
  emit();
  return { ok: true, quote };
}

/* ── Provider side ────────────────────────────────────────────────────────── */

/**
 * The provider's payout breakdown for the accepted bid.
 * TODO API: GET /api/v1/providers/me/earnings/{job_id}
 */
export async function getProviderEarnings(jobId: string): Promise<{
  job: ReturnType<typeof mockJobSummary>;
  payout: ProviderPayout;
}> {
  await wait();
  return {
    job: mockJobSummary(mockDb.billCents, jobId),
    payout: buildProviderPayout(mockDb.billCents),
  };
}

/**
 * The provider reached the location: notify the client and start the 5-minute
 * response window.
 * TODO API: POST /api/v1/jobs/{job_id}/arrived
 */
export async function markArrived(jobId: string): Promise<ArrivalState> {
  await wait(400);
  const now = Date.now();
  const state: ArrivalState = {
    jobId,
    arrivedAtMs: now,
    responseDeadlineMs: now + ARRIVAL_RESPONSE_MS,
    cancelEnabled: false,
  };
  mockDb.arrivals.set(jobId, state);
  mockDb.notifications.push({ titleKey: 'pay_arrive_sent', jobId, atMs: now });
  emit();
  return state;
}

/**
 * The arrival state (the cancel button unlocks when the window closes).
 * TODO API: GET /api/v1/jobs/{job_id}/arrival
 */
export async function getArrivalState(jobId: string): Promise<ArrivalState | null> {
  const state = mockDb.arrivals.get(jobId);
  if (!state) return null;
  return { ...state, cancelEnabled: Date.now() >= state.responseDeadlineMs };
}

/**
 * The mock notifications "sent" to the client (proves the arrival message).
 * TODO API: REMOVE — the backend pushes this to the client's notification feed.
 */
export async function getMockNotifications(): Promise<typeof mockDb.notifications> {
  return [...mockDb.notifications];
}

/* ── TEMPORARY test controls (remove at API integration) ──────────────────── */

/**
 * The current test-control state.
 * TODO API: REMOVE.
 */
export async function getMockControls(): Promise<MockControls> {
  return {
    completedTasks: mockDb.completedTasks,
    billCents: mockDb.billCents,
    savedCards: mockDb.savedCardsMode,
    creditPoints: mockDb.creditPoints,
    nextResult: mockDb.nextResult,
    paymentWindowMs: mockDb.paymentWindowMs,
  };
}

/**
 * Update the test controls. Changing the timer restarts the window of every job
 * that is still Short Listed, so "0:15" expires in front of the reviewer.
 * TODO API: REMOVE.
 */
export async function setMockControls(patch: Partial<MockControls>): Promise<MockControls> {
  if (patch.completedTasks !== undefined) mockDb.completedTasks = patch.completedTasks;
  if (patch.billCents !== undefined) mockDb.billCents = patch.billCents;
  if (patch.creditPoints !== undefined) mockDb.creditPoints = patch.creditPoints;
  if (patch.nextResult !== undefined) mockDb.nextResult = patch.nextResult;
  if (patch.savedCards !== undefined) {
    mockDb.savedCardsMode = patch.savedCards;
    mockDb.savedCards = patch.savedCards === 'none' ? [] : [...MOCK_CARDS];
  }
  if (patch.paymentWindowMs !== undefined) {
    mockDb.paymentWindowMs = patch.paymentWindowMs;
    mockDb.records.forEach((record) => {
      if (record.status === 'short_listed') {
        record.expiresAtMs = Date.now() + patch.paymentWindowMs!;
      }
    });
  }
  emit();
  return getMockControls();
}

/**
 * Reset every mock record (used when the demo is replayed from the start).
 * TODO API: REMOVE.
 */
export async function resetMockPayments(): Promise<void> {
  mockDb.records.clear();
  mockDb.receipts.clear();
  mockDb.stagedCards.clear();
  mockDb.arrivals.clear();
  mockDb.notifications = [];
  mockDb.savedCards = [...MOCK_CARDS];
  mockDb.savedCardsMode = 'one';
  mockDb.completedTasks = 3;
  mockDb.billCents = 3000;
  mockDb.creditPoints = 50;
  mockDb.nextResult = 'success';
  mockDb.paymentWindowMs = PAYMENT_WINDOW_MS;
  emit();
}

/** Exposed for the summary preview only (never used to charge anything). */
export const PAYMENT_CONSTANT_PREVIEW = {
  platformFeeCents: PLATFORM_FEE_CENTS,
  instalmentsMinBillCents: INSTALMENTS_MIN_BILL_EUR * 100,
  paymentWindowMs: PAYMENT_WINDOW_MS,
};
