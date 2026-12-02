/**
 * /payment/saved-cards — the account's saved cards.
 *
 * GATED: GET /payment-methods answers 404 on the live API, so the list is not
 * rendered from the local mock.
 */

import SavedCardsScreen from '@/features/payments/screens/SavedCardsScreen';
import PaymentUnavailable from '@/components/PaymentUnavailable';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

export default function SavedCardsRoute() {
  if (!PAYMENT_UI_ENABLED) return <PaymentUnavailable />;
  return <SavedCardsScreen />;
}
