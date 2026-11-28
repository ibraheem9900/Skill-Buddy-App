import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/services/api';
import { registerSessionReset } from '@/lib/sessionReset';
import type { JobListItem } from '@/types';

/**
 * The jobs the floating reminder reads — GET /api/v1/jobs (the same list the
 * Jobs tab uses; the backend scopes it to the caller).
 *
 * Read once per session, refreshed on focus only when the cache is older than
 * STALE_MS, so switching tabs does not re-request the list on every tap. A
 * failure leaves the cache untouched: reminders simply do not appear, because
 * a reminder must never be invented from a failed request.
 */
const STALE_MS = 120_000;

interface Cache {
  ownerId: string | null;
  jobs: JobListItem[] | null;
  fetchedAt: number;
}

let cache: Cache = { ownerId: null, jobs: null, fetchedAt: 0 };

registerSessionReset(() => {
  cache = { ownerId: null, jobs: null, fetchedAt: 0 };
});

export function useReminderJobs(enabled: boolean) {
  const { user } = useAuth();
  const ownerId = user?.id != null ? String(user.id) : null;
  const [jobs, setJobs] = useState<JobListItem[] | null>(
    cache.ownerId === ownerId ? cache.jobs : null
  );
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (force = false) => {
      if (!enabled || ownerId === null || inFlight.current) return;
      const fresh =
        cache.ownerId === ownerId && cache.jobs !== null && Date.now() - cache.fetchedAt < STALE_MS;
      if (!force && fresh) {
        setJobs(cache.jobs);
        return;
      }
      inFlight.current = true;
      try {
        const { data } = await authApi.listJobs({ limit: 50, offset: 0 });
        if (!mounted.current) return;
        const rows = Array.isArray(data) ? data : [];
        cache = { ownerId, jobs: rows, fetchedAt: Date.now() };
        setJobs(rows);
      } catch {
        // Keep the last good list; no invented reminders.
        if (mounted.current) setJobs(cache.ownerId === ownerId ? cache.jobs : null);
      } finally {
        inFlight.current = false;
      }
    },
    [enabled, ownerId]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return { jobs, refresh: () => load(true) };
}

export default useReminderJobs;
