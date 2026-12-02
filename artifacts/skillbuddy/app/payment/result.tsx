/**
 * /payment/result — processing, success/receipt, failure and expired.
 *
 * Gated with the rest of the payment flow: the result screen's receipt comes
 * from the local mock service, so it is not rendered until a real gateway exists.
 */

import PaymentResultScreen from '@/features/payments/screens/PaymentResultScreen';
import PaymentUnavailable from '@/components/PaymentUnavailable';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

export default function PaymentResultRoute() {
  if (!PAYMENT_UI_ENABLED) return <PaymentUnavailable />;
  return <PaymentResultScreen />;
}
