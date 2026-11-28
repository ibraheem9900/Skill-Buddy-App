/**
 * jobHistory.ts — pure rules for the client's "History" view.
 *
 * STATUS VALUES come from the live OpenAPI JobStatus enum (21 values). Finished
 * work is these nine; everything else is active. An unknown status is NOT
 * silently classified — `historyStatusOf` returns null and the caller leaves
 * the job out of History rather than guessing.
 *
 * The live GET /api/v1/jobs accepts ONE `status` (not a list), so History reads
 * one first page per finished status and merges them here, de-duplicated by id
 * and newest first.
 */

export const HISTORY_STATUSES = [
  'COMPLETED',
  'APPROVED',
  'AUTO_APPROVED',
  'CLOSED',
  'CANCELLED',
  'CANCELLED_BY_CLIENT',
  'CANCELLED_BY_PROVIDER',
  'DISPUTED_BY_CLIENT',
  'DISPUTED_BY_PROVIDER',
] as const;

export type HistoryStatus = (typeof HISTORY_STATUSES)[number];

const HISTORY_SET: ReadonlySet<string> = new Set(HISTORY_STATUSES);

export function isHistoryStatus(status: unknown): status is HistoryStatus {
  return typeof status === 'string' && HISTORY_SET.has(status);
}

/** The history bucket for a job status, or null for active/unknown statuses. */
export function historyStatusOf(status: unknown): HistoryStatus | null {
  return isHistoryStatus(status) ? status : null;
}

type HistoryRow = { id: number; status?: string | null; created_at?: string | null };

/** Newest first, de-duplicated by id. Rows without a numeric id are dropped. */
export function mergeHistoryRows<T extends HistoryRow>(rows: T[]): T[] {
  const seen = new Set<number>();
  const out: T[] = [];
  for (const row of rows) {
    if (!row || typeof row.id !== 'number' || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out.sort((a, b) => {
    const at = a.created_at ? Date.parse(a.created_at) : 0;
    const bt = b.created_at ? Date.parse(b.created_at) : 0;
    return (Number.isFinite(bt) ? bt : 0) - (Number.isFinite(at) ? at : 0);
  });
}

/** Merge per-status pages in the order the requests completed. */
export function mergeHistoryPages<T extends HistoryRow>(pages: T[][]): T[] {
  return mergeHistoryRows(pages.flat());
}

/* ────────────────────────────────────────────────────────────── pagination ──
 * The live list endpoint takes ONE status plus limit/offset, so "load more" is
 * a per-status cursor: every finished status that has not run out is asked for
 * its next OFF_SET, the pages are merged by date and de-duplicated by id. That
 * is real infinite scroll without a multi-status filter, and it stays correct
 * when one status is much longer than another.
 */

export const HISTORY_PAGE_SIZE = 20;

/* ─────────────────────────────────────── Part 3: the "/successful/" view ──
 * The project document defines a SUCCESSFUL task as **Approved or Closed**.
 * The live JobStatus enum also has COMPLETED and AUTO_APPROVED; the document
 * does not name them, so they are deliberately NOT counted as successful here
 * (reported as a mismatch for the boss in docs/part3-report.md). `EXPIRED` does
 * not exist in the live enum at all, so the Expired chip can only ever be empty.
 */

export const SUCCESSFUL_STATUSES = ['APPROVED', 'CLOSED'] as const;

export const CANCELLED_STATUSES = ['CANCELLED', 'CANCELLED_BY_CLIENT', 'CANCELLED_BY_PROVIDER'] as const;

/** No EXPIRED value exists in the live enum (verified in openapi.json). */
export const EXPIRED_STATUS_AVAILABLE = false;

export type HistoryFilter = 'successful' | 'all' | 'cancelled' | 'expired';

/** The chips, in display order; "Successful" is the documented default. */
export const HISTORY_FILTERS: readonly HistoryFilter[] = ['successful', 'all', 'cancelled', 'expired'];

export function isSuccessfulStatus(status: unknown): boolean {
  return typeof status === 'string' && (SUCCESSFUL_STATUSES as readonly string[]).includes(status);
}

/** Narrow merged history rows to one chip. Unknown/expired → []. */
export function filterHistoryRows<T extends { status?: string | null }>(
  rows: readonly T[],
  filter: HistoryFilter
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  switch (filter) {
    case 'all':
      return list.slice();
    case 'successful':
      return list.filter((row) => isSuccessfulStatus(row.status));
    case 'cancelled':
      return list.filter(
        (row) => typeof row.status === 'string' && (CANCELLED_STATUSES as readonly string[]).includes(row.status)
      );
    case 'expired':
      return list.filter((row) => row.status === 'EXPIRED'); // never present today
    default:
      return [];
  }
}

/**
 * The small summary line above the list. Only the COUNT is real: GET /api/v1/jobs
 * returns no money field per row, so a "total spent" figure would have to be
 * invented — it stays null and the UI simply omits it.
 */
export function summarizeHistory<T extends { status?: string | null }>(
  rows: readonly T[],
  filter: HistoryFilter = 'successful'
): { count: number; spentCents: number | null } {
  return { count: filterHistoryRows(rows, filter).length, spentCents: null };
}

export interface HistoryCursor {
  status: HistoryStatus;
  /** Next offset to request for this status. */
  offset: number;
  /** True once the status returned a short page (or no rows). */
  done: boolean;
}

export function initialHistoryCursors(pageSize: number = HISTORY_PAGE_SIZE): HistoryCursor[] {
  return HISTORY_STATUSES.map((status) => ({ status, offset: 0, done: false }));
}

/**
 * Advance one cursor by the page the server just returned. The list is done for
 * that status when the page is shorter than the requested size — the API sends
 * no total, so a short page is the only end-of-list signal it documents.
 */
export function advanceHistoryCursor(
  cursor: HistoryCursor,
  pageLength: number,
  pageSize: number = HISTORY_PAGE_SIZE
): HistoryCursor {
  const length = Number.isFinite(pageLength) && pageLength > 0 ? pageLength : 0;
  return {
    status: cursor.status,
    offset: cursor.offset + length,
    done: length < pageSize,
  };
}

/** Cursors still worth asking (nothing left to fetch → empty array). */
export function pendingHistoryCursors(cursors: readonly HistoryCursor[]): HistoryCursor[] {
  return cursors.filter((cursor) => !cursor.done);
}

export function hasMoreHistory(cursors: readonly HistoryCursor[]): boolean {
  return pendingHistoryCursors(cursors).length > 0;
}

/** Merge one new page into the list already on screen (dedupe + newest first). */
export function mergeHistoryPage<T extends HistoryRow>(existing: T[], page: T[]): T[] {
  return mergeHistoryRows([...existing, ...page]);
}

/** True when the page added nothing — the caller may stop asking. */
export function pageAddedNothing<T extends HistoryRow>(existing: T[], page: T[]): boolean {
  if (page.length === 0) return true;
  const seen = new Set(existing.map((row) => row.id));
  return page.every((row) => seen.has(row.id));
}
