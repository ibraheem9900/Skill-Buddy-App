/**
 * reminderDismiss.ts — per-item dismissal of the floating banner.
 *
 * Persisted per USER and per DAY: a banner dismissed today stays away for that
 * item, and tomorrow the set starts empty so a still-pending payment is shown
 * again (a dismissal is not a fix). Pure + testable; the storage wrapper lives
 * with the component, like lib/hiddenJobs.
 */

export interface DismissedReminders {
  /** `YYYY-MM-DD` (local) the ids belong to. */
  day: string;
  ids: string[];
}

/** Local calendar day key, e.g. `2026-11-28`. */
export function dayKey(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dismissedStorageKey(userId: number | string | null | undefined): string {
  if (userId === null || userId === undefined || String(userId).trim() === '') return '';
  return `skillbuddy.reminders.dismissed.${String(userId).trim()}`;
}

/** Read a stored value into today's set; yesterday's ids are dropped. */
export function parseDismissed(raw: string | null | undefined, today: string): DismissedReminders {
  if (!raw) return { day: today, ids: [] };
  try {
    const parsed = JSON.parse(raw) as { day?: unknown; ids?: unknown };
    if (typeof parsed?.day !== 'string' || parsed.day !== today) return { day: today, ids: [] };
    const ids = Array.isArray(parsed.ids)
      ? parsed.ids.filter((id): id is string => typeof id === 'string')
      : [];
    return { day: today, ids: Array.from(new Set(ids)) };
  } catch {
    return { day: today, ids: [] };
  }
}

export function addDismissed(
  state: DismissedReminders,
  id: string,
  today: string
): DismissedReminders {
  const base = state.day === today ? state : { day: today, ids: [] };
  if (typeof id !== 'string' || id.length === 0) return base;
  return { day: today, ids: Array.from(new Set([...base.ids, id])) };
}

export function isDismissed(state: DismissedReminders, id: string, today: string): boolean {
  return state.day === today && state.ids.includes(id);
}
