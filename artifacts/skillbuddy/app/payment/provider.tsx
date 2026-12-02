/**
 * /payment/provider — the provider's payout summary for the accepted bid.
 *
 * GATED: there is no payout/earnings-per-job endpoint (both payout routes answer
 * 404), so the breakdown is not rendered from the local mock. The real provider
 * wallet (GET /wallet/provider) is shown on the Earnings screen instead.
 */

import ProviderEarningsScreen from '@/features/payments/screens/ProviderEarningsScreen';
import PaymentUnavailable from '@/components/PaymentUnavailable';
import { PAYMENT_UI_ENABLED } from '@/features/payments/constants/paymentRules';

export default function ProviderEarningsRoute() {
  if (!PAYMENT_UI_ENABLED) return <PaymentUnavailable />;
  return <ProviderEarningsScreen />;
}
