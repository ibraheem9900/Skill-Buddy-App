/**
 * dateSelection.ts — which date control a booking gets (boss's item 6).
 *
 * THE RULE
 *   URGENT, single day   → exactly two buttons: Today / Tomorrow (the previous
 *                          behaviour). Slots that already started today stay
 *                          disabled with "Already started".
 *   REGULAR, single day  → the SAME seven-day strip as the multi-day flow,
 *                          starting today, single-select: one day always, no
 *                          "N of 7 days selected", and the red "needs a time"
 *                          dot only under the selected day.
 *   MULTI-day            → the multi-select strip, unchanged.
 *
 * The app marks a job as urgent with `request_type` ('urgent' / 'regular', the
 * same flag the Bids screen prints as its "Regular" chip). Everything below is
 * pure so the switch is tested without rendering a screen.
 */

export type ScheduleMode = 'urgent-two-days' | 'single-week' | 'multi-week';

/** The two days an urgent job may use, as device-local `YYYY-MM-DD` keys. */
export interface UrgentDays {
  today: string;
  tomorrow: string;
}

function keyOf(day: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Today + tomorrow keys, in that order. */
export function urgentDayKeys(now: Date = new Date()): UrgentDays {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return { today: keyOf(today), tomorrow: keyOf(tomorrow) };
}

/** Today / Tomorrow buttons, with the day each one means. */
export function urgentDayOptions(
  now: Date = new Date()
): Array<{ key: 'today' | 'tomorrow'; dateKey: string }> {
  const days = urgentDayKeys(now);
  return [
    { key: 'today', dateKey: days.today },
    { key: 'tomorrow', dateKey: days.tomorrow },
  ];
}

/** The ONE date control this booking must render. */
export function scheduleModeFor(
  requestType: string | null | undefined,
  bookingKind: string | null | undefined
): ScheduleMode {
  const multi = bookingKind === 'multi_day' || bookingKind === 'multiple_days';
  if (multi) return 'multi-week';
  return String(requestType ?? '').toLowerCase() === 'urgent' ? 'urgent-two-days' : 'single-week';
}

/** True when the strip is the single-select one (regular single-day). */
export function isSingleSelectStrip(mode: ScheduleMode): boolean {
  return mode === 'single-week';
}

/**
 * Does `dateKey` fall in the seven-day window that starts today? Used by the
 * regular single-day validation (a real `YYYY-MM-DD`, never in the past).
 */
export function isInWeekWindow(dateKey: string, now: Date = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return false;
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(day.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  return diffDays >= 0 && diffDays < 7;
}

/** Urgent dates are today or tomorrow, nothing else. */
export function isUrgentDateAllowed(dateKey: string, now: Date = new Date()): boolean {
  const days = urgentDayKeys(now);
  return dateKey === days.today || dateKey === days.tomorrow;
}

/**
 * Single-day validation, by mode. Returns a translation key or null when the
 * date is acceptable. Multi-day is validated by the task rules (at least two
 * distinct days) and keeps its existing path.
 */
export function singleDayDateError(
  dateKey: string | null | undefined,
  mode: ScheduleMode,
  now: Date = new Date()
): 'post_err_date_required' | 'post_err_time_past' | null {
  if (!dateKey) return 'post_err_date_required';
  if (mode === 'urgent-two-days') return isUrgentDateAllowed(dateKey, now) ? null : 'post_err_time_past';
  if (mode === 'single-week') return isInWeekWindow(dateKey, now) ? null : 'post_err_time_past';
  return null;
}
