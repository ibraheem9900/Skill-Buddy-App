import { DAY_END_MINUTES } from '@/lib/timeSlots';

/**
 * hoursFit.ts — the "a day never runs past 11:00 PM" rule, in ONE place.
 *
 * Boss's item 5. The numbers were duplicated across the wizard, the Edit Day
 * sheet and the bid form, so they could disagree. This module owns them:
 *
 *   DAY_END = 23:00 (Europe/Tallinn is the day the job happens in)
 *
 *   CLIENT maximum hours = DAY_END − the START of the LATEST selected slot
 *     only 8–11 AM          → 15 h
 *     11 AM–2 PM            → 12 h
 *     2–5 PM                →  9 h
 *     5–8 PM                →  6 h
 *     8–11 PM               →  3 h
 *     Anytime (8 AM–11 PM)  → 15 h
 *     8–11 AM + 8–11 PM     →  3 h
 *
 *   PROVIDER arrival = inside one of the day's selected slots, later than "now"
 *   for today, AND arrival + expected hours ≤ DAY_END. The window the picker
 *   offers is therefore [slotStart, min(slotEnd, DAY_END − hours)].
 *
 * Existing jobs that already violate the rule are never rewritten here: the
 * functions are used only when the user edits or submits.
 */

/** 11:00 PM, in minutes since local midnight. */
export const DAY_END = DAY_END_MINUTES;

/** The latest start among the slot starts, or null when none is usable. */
export function latestStartOf(starts: readonly number[]): number | null {
  const usable = starts.filter((start) => Number.isFinite(start) && start >= 0 && start < DAY_END);
  if (usable.length === 0) return null;
  return Math.max(...usable);
}

/**
 * The client's maximum expected hours for a set of slot starts. The LATEST
 * start decides, because every selected slot must be able to fit the hours.
 */
export function maxHoursForSlots(starts: readonly number[]): number | null {
  const latest = latestStartOf(starts);
  if (latest === null) return null;
  return Math.floor((DAY_END - latest) / 60);
}

/** The last moment a provider may arrive and still finish inside the day. */
export function lastArrivalFor(hours: number, dayEnd: number = DAY_END): number {
  const duration = Math.max(1, Math.round(Number.isFinite(hours) ? hours : 1)) * 60;
  return dayEnd - duration;
}

/**
 * The arrival window to OFFER for one slot: it starts at the slot's start and
 * ends at min(the slot's end, the last arrival that still fits the hours).
 * `null` when the two do not overlap (the slot cannot fit the job at all).
 */
export function arrivalWindow(
  slotStart: number,
  slotEnd: number,
  hours: number
): { from: number; to: number } | null {
  const to = Math.min(slotEnd, lastArrivalFor(hours));
  if (!Number.isFinite(slotStart) || !Number.isFinite(to) || to < slotStart) return null;
  return { from: slotStart, to };
}

export type ArrivalViolation = 'outside-slot' | 'before-now' | 'past-day-end';

/**
 * Validate one chosen arrival.
 *   • it must lie inside [slotStart, slotEnd) — the slot the client chose;
 *   • for TODAY it must be later than the current clock (null = not today);
 *   • arrival + hours must not pass DAY_END.
 * Returns the FIRST violation, so the form can name it, or null when valid.
 */
export function arrivalViolation(
  arrivalMinutes: number,
  slotStart: number,
  slotEnd: number,
  hours: number,
  nowMinutes: number | null = null
): ArrivalViolation | null {
  if (!Number.isFinite(arrivalMinutes)) return 'outside-slot';
  if (arrivalMinutes < slotStart || arrivalMinutes >= slotEnd) return 'outside-slot';
  if (nowMinutes !== null && arrivalMinutes <= nowMinutes) return 'before-now';
  if (arrivalMinutes + Math.max(1, Math.round(hours)) * 60 > DAY_END) return 'past-day-end';
  return null;
}

/** Is there ANY arrival left for this slot today? */
export function hasValidArrival(
  slotStart: number,
  slotEnd: number,
  hours: number,
  nowMinutes: number | null = null
): boolean {
  const window = arrivalWindow(slotStart, slotEnd, hours);
  if (!window) return false;
  const first = nowMinutes === null ? window.from : Math.max(window.from, nowMinutes + 30);
  return first <= window.to;
}
