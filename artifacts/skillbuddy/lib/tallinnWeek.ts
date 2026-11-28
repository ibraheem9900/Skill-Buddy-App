/**
 * tallinnWeek.ts — Monday-to-Sunday weeks in Europe/Tallinn, computed exactly.
 *
 * WHY NOT `weekStartOf` FROM lib/earnings: that helper uses the DEVICE's local
 * timezone. A pilot travelling to Berlin or London would then see a different
 * "week" than the payout calendar, and a Sunday 23:30 Tallinn transaction could
 * fall into the next week. Weeks here are always the Tallinn business week.
 *
 * The computation never assumes a fixed UTC offset (Estonia is UTC+2 in winter
 * and UTC+3 in summer, and the switch happens inside some weeks):
 *   1. read the wall-clock date/time in Europe/Tallinn through Intl,
 *   2. resolve a wall-clock midnight to an instant by measuring the real offset
 *      at that instant and correcting it (twice is enough: the offset at the
 *      guess and at the corrected instant can differ only across a DST switch),
 *   3. step whole days from the wall-clock date, so a 23- or 25-hour DST day is
 *      handled by the calendar and never by adding 86 400 000 ms.
 *
 * Every exported function returns null / NaN on unreadable input rather than
 * guessing a date.
 */

export const TALLINN_TZ = 'Europe/Tallinn';

export interface TallinnParts {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
  hour: number;
  minute: number;
  second: number;
}

const PARTS_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: TALLINN_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** Wall-clock parts in Europe/Tallinn, or null for an unreadable timestamp. */
export function tallinnParts(ms: number): TallinnParts | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  const parts = PARTS_FORMAT.formatToParts(new Date(ms));
  const pick = (type: string): number => {
    const found = parts.find((part) => part.type === type);
    return found ? Number(found.value) : NaN;
  };
  const result: TallinnParts = {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  };
  return Object.values(result).every((value) => Number.isFinite(value)) ? result : null;
}

/** 'YYYY-MM-DD' in Europe/Tallinn ('' when unreadable). */
export function tallinnDateKey(ms: number): string {
  const parts = tallinnParts(ms);
  if (!parts) return '';
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

/** Offset of Tallinn against UTC at this instant, in minutes (+120 / +180). */
export function tallinnOffsetMinutes(ms: number): number {
  const parts = tallinnParts(ms);
  if (!parts) return NaN;
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60_000);
}

/**
 * The instant at which the Tallinn wall clock reads `y-m-d 00:00`.
 *
 * `month` is 1-based; out-of-range days/months roll over through Date.UTC (so
 * `-1` days means the last day of the previous month), which is how the week
 * helpers step without any date library.
 */
export function tallinnMidnightUtc(year: number, month: number, day: number): number {
  if (![year, month, day].every((value) => Number.isFinite(value))) return NaN;
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0);
  // Two corrections are enough: the offset moves by an hour at most twice a
  // year, and both measurements land on the same side after the first fix.
  let instant = guess - tallinnOffsetMinutes(guess) * 60_000;
  instant = guess - tallinnOffsetMinutes(instant) * 60_000;
  return instant;
}

/** Monday 00:00 Europe/Tallinn of the week containing `ms` (NaN if invalid). */
export function tallinnWeekStart(ms: number): number {
  const parts = tallinnParts(ms);
  if (!parts) return NaN;
  // getUTCDay on the WALL-CLOCK date: 0 = Sunday … 6 = Saturday.
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const backToMonday = (weekday + 6) % 7;
  return tallinnMidnightUtc(parts.year, parts.month, parts.day - backToMonday);
}

/** The next Monday 00:00 Europe/Tallinn after the week that starts at `weekStart`. */
export function tallinnWeekEnd(weekStart: number): number {
  const parts = tallinnParts(weekStart);
  if (!parts) return NaN;
  return tallinnMidnightUtc(parts.year, parts.month, parts.day + 7);
}

/** `[start, end)` of the Tallinn week containing `ms`. */
export function tallinnWeekRange(ms: number): { start: number; end: number } {
  const start = tallinnWeekStart(ms);
  return { start, end: tallinnWeekEnd(start) };
}

/** Whole weeks back/forward from a week start (calendar-correct across DST). */
export function shiftTallinnWeek(weekStart: number, delta: number): number {
  const parts = tallinnParts(weekStart);
  if (!parts) return NaN;
  return tallinnMidnightUtc(parts.year, parts.month, parts.day + delta * 7);
}

/** Is this instant inside the [start, end) Tallinn week? */
export function isInTallinnWeek(ms: number, weekStart: number): boolean {
  if (!Number.isFinite(ms) || !Number.isFinite(weekStart)) return false;
  const end = tallinnWeekEnd(weekStart);
  return ms >= weekStart && ms < end;
}

/** The Tallinn week key ('YYYY-MM-DD' of its Monday) for a timestamp. */
export function tallinnWeekKey(ms: number): string {
  return tallinnDateKey(tallinnWeekStart(ms));
}

/** Can the navigator move one week forward from `weekStart` at `nowMs`? */
export function canGoToNextTallinnWeek(weekStart: number, nowMs: number): boolean {
  return shiftTallinnWeek(weekStart, 1) <= tallinnWeekStart(nowMs);
}
