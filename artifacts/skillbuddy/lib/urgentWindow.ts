/**
 * urgentWindow.ts — which slots an URGENT job may still be booked into.
 *
 * Rule: a slot is selectable only when it STARTS in [now, now + 12 h], with the
 * end boundary INCLUSIVE. The window is computed on absolute instants
 * (Europe/Tallinn wall clock, DST-correct through `tallinnOffsetMinutes`), with
 * an injectable `now` so every boundary is unit-tested and the screen and the
 * test never disagree.
 *
 * Anytime counts as starting NOW while it is before 23:00 (it is "the rest of
 * the working day"), and as 08:00 on a future day.
 *
 * Pure: no React, no Date.now() except as a default argument.
 */

import { URGENT_WINDOW_MINUTES } from '../constants/urgent';
import { tallinnOffsetMinutes } from './tallinnWeek';

export interface UrgentSlotInput {
  key: string;
  startMinutes: number;
  endMinutes: number;
}

export type SlotEligibility = 'available' | 'already_started' | 'outside_window';

/**
 * The absolute instant of a Tallinn wall-clock minute on the day whose Tallinn
 * midnight is `dayStartMs`. The offset is re-read at the target so the DST
 * change day stays exact.
 */
export function tallinnWallInstant(dayStartMs: number, minutesSinceMidnight: number): number {
  if (!Number.isFinite(dayStartMs) || !Number.isFinite(minutesSinceMidnight)) return NaN;
  const naive = dayStartMs + minutesSinceMidnight * 60_000;
  const offsetAtMidnight = tallinnOffsetMinutes(dayStartMs);
  const offsetAtTarget = tallinnOffsetMinutes(naive);
  return naive + (offsetAtTarget - offsetAtMidnight) * 60_000;
}

/** The start instant of a slot on a given Tallinn day (Anytime = 08:00). */
export function urgentStartInstant(slot: UrgentSlotInput, dayStartMs: number): number {
  const minutes = slot.key === 'ANYTIME' ? 8 * 60 : slot.startMinutes;
  return tallinnWallInstant(dayStartMs, minutes);
}

/**
 * Availability of one slot for an urgent job.
 *   already_started — the start is in the past (kept disabled, "Already started")
 *   outside_window  — the start is later than now + 12 h
 *   available       — now ≤ start ≤ now + 12 h
 */
export function urgentSlotEligibility(
  slot: UrgentSlotInput,
  dayStartMs: number,
  nowMs: number
): SlotEligibility {
  const start = urgentStartInstant(slot, dayStartMs);
  if (!Number.isFinite(start)) return 'outside_window';
  if (start < nowMs) return 'already_started';
  if (start > nowMs + URGENT_WINDOW_MINUTES * 60_000) return 'outside_window';
  return 'available';
}

/** Convenience predicate for a chip. */
export function isUrgentSlotAvailable(
  slot: UrgentSlotInput,
  dayStartMs: number,
  nowMs: number
): boolean {
  return urgentSlotEligibility(slot, dayStartMs, nowMs) === 'available';
}

/**
 * Does ANY slot of this day start inside the urgent window? Drives the
 * disabled "Today" / "Tomorrow" buttons.
 */
export function hasUrgentSlot(slots: readonly UrgentSlotInput[], dayStartMs: number, nowMs: number): boolean {
  return slots.some((slot) => isUrgentSlotAvailable(slot, dayStartMs, nowMs));
}

/** Anytime may be offered for TODAY only while the working day has not ended. */
export function anytimeAvailableToday(nowMs: number): boolean {
  const parts = tallinnLocalMinutes(nowMs);
  return parts !== null && parts < 23 * 60;
}

/** Tallinn minutes since midnight for an instant (null when unreadable). */
export function tallinnLocalMinutes(ms: number): number | null {
  if (!Number.isFinite(ms)) return null;
  // Shift into Tallinn wall time, then read UTC parts.
  const shifted = new Date(ms + tallinnOffsetMinutes(ms) * 60_000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/**
 * The whole urgent decision, as one object the booking step renders:
 *   tomorrowEnabled  — the "Tomorrow" chip may be tapped
 *   todayEnabled     — the "Today" chip may be tapped
 *   noneAtAll        — show "No urgent slots are available right now"
 *   anyEligible      — any slot on either day
 */
export function urgentAvailability(input: {
  todaySlots: readonly UrgentSlotInput[];
  tomorrowSlots: readonly UrgentSlotInput[];
  todayStartMs: number;
  tomorrowStartMs: number;
  nowMs: number;
}): {
  todayEnabled: boolean;
  tomorrowEnabled: boolean;
  noneAtAll: boolean;
} {
  const todayEnabled = hasUrgentSlot(input.todaySlots, input.todayStartMs, input.nowMs);
  const tomorrowEnabled = hasUrgentSlot(input.tomorrowSlots, input.tomorrowStartMs, input.nowMs);
  return { todayEnabled, tomorrowEnabled, noneAtAll: !todayEnabled && !tomorrowEnabled };
}
