import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from '@/services/api';
import { hasClientCard, type ClientPublicProfileLike } from '@/lib/clientPublicProfile';

/**
 * GET /api/v1/jobs/{job_id}/client-profile — the public-safe client card.
 *
 * FOUR OUTCOMES, kept apart on purpose:
 *   idle / loading
 *   ready        the endpoint answered with a usable card
 *   unavailable  403 (not allowed) or 404 (endpoint not deployed / job gone)
 *   error        network or server failure — retryable
 *
 * The card component renders ONLY for `ready`, so the job screens show nothing
 * at all on 404/403 (no placeholder numbers, no empty avatar).
 */
export type JobClientProfileStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

export function useJobClientProfile(jobId: number | null, enabled = true) {
  const [status, setStatus] = useState<JobClientProfileStatus>('idle');
  const [profile, setProfile] = useState<ClientPublicProfileLike | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!enabled || jobId === null || inFlight.current) return;
    inFlight.current = true;
    setStatus('loading');
    try {
      const { data } = await authApi.getJobClientProfile(jobId);
      if (!mounted.current) return;
      if (hasClientCard(data)) {
        setProfile(data);
        setStatus('ready');
      } else {
        setProfile(null);
        setStatus('unavailable');
      }
    } catch (error: unknown) {
      if (!mounted.current) return;
      const httpStatus = (error as { response?: { status?: number } } | null)?.response?.status;
      setProfile(null);
      setStatus(httpStatus === 403 || httpStatus === 404 ? 'unavailable' : 'error');
    } finally {
      inFlight.current = false;
    }
  }, [enabled, jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { status, profile, retry: load };
}

export default useJobClientProfile;
