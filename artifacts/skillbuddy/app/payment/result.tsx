/**
 * /payment/result — processing, success/receipt, failure and expired.
 *
 * The mode is a route parameter, so one screen owns the whole outcome and the
 * processing screen can `replace` itself with the real result (no back into a
 * spinner).
 */

import PaymentResultScreen from '@/features/payments/screens/PaymentResultScreen';

export default PaymentResultScreen;
