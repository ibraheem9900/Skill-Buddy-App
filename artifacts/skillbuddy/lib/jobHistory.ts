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
