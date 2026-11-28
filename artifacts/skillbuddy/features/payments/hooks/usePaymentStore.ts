/**
 * usePaymentStore — a version counter that re-renders a screen when the mock
 * service changes (test controls, a staged card, a job status).
 *
 * TEMPORARY by nature: it disappears with the mock, because the real data comes
 * from React Query cache invalidation instead.
 */

import { useEffect, useState } from 'react';
import { subscribeMockPayments } from '../services/paymentsService';

export function usePaymentStoreVersion(): number {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribeMockPayments(() => setVersion((value) => value + 1));
    return unsubscribe;
  }, []);

  return version;
}
