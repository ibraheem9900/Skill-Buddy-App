import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from '@/services/api';
import type { InvoiceResponse } from '@/types';

/**
 * GET /api/v1/jobs/{job_id}/invoice — the client's REAL invoice.
 *
 * `status` is 'idle' until a numeric job id is given. A 404/403/405 means the
 * backend has no invoice for this job (not created yet, or not this user's):
 * 'unavailable' — the breakdown is simply not rendered. A network/5xx failure is
 * 'error' and keeps no data, so no figure is ever shown from a stale cache.
 *
 * READ-ONLY: nothing here creates, charges or mutates an invoice.
 */
export type JobInvoiceStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

export function useJobInvoice(jobId: number | null) {
  const [status, setStatus] = useState<JobInvoiceStatus>('idle');
  const [invoice, setInvoice] = useState<InvoiceResponse | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (jobId === null || !Number.isInteger(jobId) || jobId <= 0) {
      setStatus('idle');
      setInvoice(null);
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus('loading');
    try {
      const { data } = await authApi.getJobInvoice(jobId);
      setInvoice(data ?? null);
      setStatus(data ? 'ready' : 'unavailable');
    } catch (error: unknown) {
      const httpStatus = (error as { response?: { status?: number } } | null)?.response?.status;
      setInvoice(null);
      setStatus(
        httpStatus === 404 || httpStatus === 403 || httpStatus === 405 ? 'unavailable' : 'error'
      );
    } finally {
      inFlight.current = false;
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { status, invoice, reload: load };
}

export default useJobInvoice;
