/**
 * /payment/add-card — the one card form.
 *
 * `?mode=pay` stages the card for the current payment (with the save checkbox);
 * `?mode=save` saves it to the account. GATED: there is no tokenize/card endpoint
 * and no PCI-compliant gateway, so the form is not rendered yet.
 */

import AddCardScreen from '@/features/payments/screens/AddCardScreen';
import PaymentUnavailable from '@/components/PaymentUnavailable';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

export default function AddCardRoute() {
  if (!PAYMENT_UI_ENABLED) return <PaymentUnavailable />;
  return <AddCardScreen />;
}
