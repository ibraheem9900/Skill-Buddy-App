import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from '@/services/api';
import type { PaymentOptionsResponse } from '@/types';

/**
 * GET /api/v1/jobs/{job_id}/payment-options — the REAL plan eligibility.
 *
 * `status` is 'idle' until a numeric job id is given. A 404/403 means the
 * endpoint is not deployed for this job yet: 'unavailable' (honest empty state),
 * NOT an error card. A network/5xx failure is 'error' and keeps no data.
 */
export type PaymentOptionsStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

export function usePaymentOptions(jobId: number | null) {
  const [status, setStatus] = useState<PaymentOptionsStatus>('idle');
  const [data, setData] = useState<PaymentOptionsResponse | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (jobId === null || !Number.isInteger(jobId) || jobId <= 0) {
      setStatus('idle');
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus('loading');
    try {
      const { data: res } = await authApi.getPaymentOptions(jobId);
      setData(res);
      setStatus('ready');
    } catch (error: unknown) {
      const httpStatus = (error as { response?: { status?: number } } | null)?.response?.status;
      setData(null);
      setStatus(httpStatus === 404 || httpStatus === 403 || httpStatus === 405 ? 'unavailable' : 'error');
    } finally {
      inFlight.current = false;
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { status, data, reload: load };
}

export default usePaymentOptions;
