import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { authApi } from '@/services/api';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_STATUSES,
  advanceHistoryCursor,
  initialHistoryCursors,
  mergeHistoryPage,
  mergeHistoryPages,
  pageAddedNothing,
  pendingHistoryCursors,
  type HistoryCursor,
} from '@/lib/jobHistory';
import type { JobListItem } from '@/types';

/**
 * The client's finished jobs — GET /api/v1/jobs, paginated per status.
 *
 * The live endpoint accepts a SINGLE `status` and has no history endpoint or
 * multi-status filter (BACKEND GAP). History therefore keeps NINE cursors (one
 * per finished status) and, on "load more", asks every cursor that has not run
 * out for its NEXT offset. Pages are merged, de-duplicated by id and sorted
 * newest first, so scrolling continues correctly even when one status is much
 * longer than another.
 *
 * END OF LIST: the list response is a bare array with no total, so a page
 * shorter than HISTORY_PAGE_SIZE is the only documented "nothing more" signal —
 * and a page that adds no new id also stops that cursor rather than looping
 * forever.
 *
 * REFRESH replaces the whole list and RESETS every cursor to offset 0, so a job
 * that finished on another device appears exactly once (no duplicates, no
 * stale rows). A focus refresh only runs after the first successful load.
 */
export type JobHistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

export function useJobHistory(enabled = true) {
  const [status, setStatus] = useState<JobHistoryStatus>('idle');
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [cursors, setCursors] = useState<HistoryCursor[]>(() => initialHistoryCursors());
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [inlineError, setInlineError] = useState(false);

  const inFlight = useRef(false);
  const mounted = useRef(true);
  const loaded = useRef(false);
  const jobsRef = useRef<JobListItem[]>([]);
  const cursorsRef = useRef<HistoryCursor[]>(initialHistoryCursors());

  jobsRef.current = jobs;
  cursorsRef.current = cursors;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** First page of EVERY finished status, then replace the list. */
  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!enabled || inFlight.current) return;
      inFlight.current = true;
      if (mode === 'refresh') setRefreshing(true);
      else setStatus('loading');
      setInlineError(false);
      try {
        const startCursors = initialHistoryCursors();
        const results = await Promise.allSettled(
          startCursors.map((cursor) =>
            // The JobApiStatus union lags the live enum for DISPUTED_*; the
            // wire accepts the documented string.
            authApi.listJobs({
              status: cursor.status as never,
              limit: HISTORY_PAGE_SIZE,
              offset: cursor.offset,
            })
          )
        );
        if (!mounted.current) return;
        if (!results.some((result) => result.status === 'fulfilled')) {
          setStatus('error');
          return;
        }
        const pages = results.map((result) =>
          result.status === 'fulfilled' && Array.isArray(result.value.data) ? result.value.data : []
        );
        const nextCursors = startCursors.map((cursor, index) =>
          results[index].status === 'fulfilled'
            ? advanceHistoryCursor(cursor, pages[index].length)
            : { ...cursor, done: true }
        );
        setJobs(mergeHistoryPages(pages));
        setCursors(nextCursors);
        setStatus('ready');
        loaded.current = true;
      } catch {
        if (mounted.current) setStatus('error');
      } finally {
        inFlight.current = false;
        if (mounted.current) setRefreshing(false);
      }
    },
    [enabled]
  );

  /** Next offset for every status that is not finished yet. */
  const loadMore = useCallback(async () => {
    if (!enabled || inFlight.current || !loaded.current) return;
    const pending = pendingHistoryCursors(cursorsRef.current);
    if (pending.length === 0) return;

    inFlight.current = true;
    setLoadingMore(true);
    setInlineError(false);
    const before = jobsRef.current;
    try {
      const results = await Promise.allSettled(
        pending.map((cursor) =>
          authApi.listJobs({
            status: cursor.status as never,
            limit: HISTORY_PAGE_SIZE,
            offset: cursor.offset,
          })
        )
      );
      if (!mounted.current) return;

      // One entry per requested status: the rows, or null when that request
      // failed (its cursor is kept so the retry asks the same offset).
      const pageByStatus = new Map<string, JobListItem[] | null>();
      pending.forEach((cursor, index) => {
        const result = results[index];
        pageByStatus.set(
          cursor.status,
          result.status === 'fulfilled' && Array.isArray(result.value.data)
            ? result.value.data
            : null
        );
      });
      let failures = 0;
      let successes = 0;
      for (const page of pageByStatus.values()) {
        if (page === null) failures += 1;
        else successes += 1;
      }
      if (successes === 0) {
        setInlineError(true);
        return;
      }

      let merged = before;
      const nextCursors = cursorsRef.current.map((cursor) => {
        if (!pageByStatus.has(cursor.status)) return cursor; // not requested
        const page = pageByStatus.get(cursor.status);
        if (page === null || page === undefined) return cursor; // retry this offset
        // A short page ends that status; a page that adds nothing also ends it,
        // so a repeating page can never be requested forever.
        if (page.length === 0 || pageAddedNothing(before, page)) {
          return { ...cursor, done: true };
        }
        merged = mergeHistoryPage(merged, page);
        return advanceHistoryCursor(cursor, page.length);
      });

      setJobs(merged);
      setCursors(nextCursors);
      if (failures > 0) setInlineError(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setLoadingMore(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!loaded.current) void load('initial');
  }, [enabled, load]);

  // A status change (a job completed elsewhere) is picked up on focus.
  useFocusEffect(
    useCallback(() => {
      if (enabled && loaded.current) void load('refresh');
    }, [enabled, load])
  );

  return {
    status,
    jobs,
    refreshing,
    loadingMore,
    inlineError,
    hasMore: pendingHistoryCursors(cursors).length > 0,
    refresh: () => load('refresh'),
    retry: () => load('initial'),
    loadMore,
    /** Not exported for UI: the status list is fixed by the schema. */
    statuses: HISTORY_STATUSES,
  };
}

export default useJobHistory;
