/**
 * /payment — the client's payment step.
 *
 * The screen itself lives in features/payments/screens so the whole feature can
 * be ported or removed as one folder. It is GATED: its data layer is still the
 * local mock, and no card/charge endpoint is deployed, so the route renders the
 * honest unavailable state until PAYMENT_UI_ENABLED is flipped on with a real
 * provider behind it.
 */

import PaymentScreen from '@/features/payments/screens/PaymentScreen';
import PaymentUnavailable from '@/components/PaymentUnavailable';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

export default function PaymentRoute() {
  if (!PAYMENT_UI_ENABLED) return <PaymentUnavailable />;
  return <PaymentScreen />;
}
