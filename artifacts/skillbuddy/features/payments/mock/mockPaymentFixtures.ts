/**
 * mockPaymentFixtures.ts — static dummy values for the payment UI.
 *
 * TEMPORARY (mock only). Addresses and names are proper nouns, so they are data
 * and not translated; the SERVICE TITLE is a translation key so every language
 * shows its own wording.
 */

import { PAYMENT_WINDOW_MS } from '../constants/paymentRules';
import type { PaymentJobSummary, SavedCard } from '../types';
import { toIsoDate } from '../utils/priceCalculator';

export const DEFAULT_PAYMENT_WINDOW_MS = PAYMENT_WINDOW_MS;

export const MOCK_CREDIT_POINTS = 50;

/** One saved Visa, so the dummy flows have something to select. */
export const MOCK_CARDS: SavedCard[] = [
  {
    id: 'card-mock-1',
    brand: 'visa',
    last4: '4242',
    expiryMonth: 4,
    expiryYear: 2029,
    isDefault: true,
    holderName: 'MOCK CLIENT',
  },
];

/** A second card, used by the "saved cards" screen after adding one. */
export const MOCK_CARDS_ALL: SavedCard[] = [
  ...MOCK_CARDS,
  {
    id: 'card-mock-2',
    brand: 'mastercard',
    last4: '4444',
    expiryMonth: 11,
    expiryYear: 2028,
    isDefault: false,
    holderName: 'MOCK CLIENT',
  },
];

/**
 * The demo job's summary. The booking is "tomorrow, 10:00–12:00" so the screen
 * always shows a future date, and the bid is filled in by the service from the
 * current mock bill.
 */
export function mockJobSummary(bidCents: number, id = 'pay-demo'): PaymentJobSummary {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    id,
    serviceTitleKey: 'pay_demo_service',
    providerName: 'Martin Tamm',
    providerAvatarUrl: null,
    providerRating: 4.8,
    dateIso: toIsoDate(tomorrow.getTime()),
    timeSlot: '10:00–12:00',
    addressLine: 'Narva mnt 7, Tallinn',
    bidCents,
  };
}
