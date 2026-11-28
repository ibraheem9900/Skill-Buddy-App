/**
 * hoursStepper.ts — the one rule set behind the Expected-hours −/+ control.
 *
 * WHY THIS EXISTS (the boss's item 4). The old control was hand-built into
 * every screen. Each copy rendered the RAW state value while deciding `disabled`
 * from a CLAMPED one, had no hit target, and used a plain onPress, so:
 *   • the "+" could look disabled while the displayed number was still below
 *     the real maximum (or the reverse);
 *   • taps were dropped because an icon-only TouchableOpacity is ~16 px and
 *     nested inside another touchable;
 *   • nothing repeated when held.
 *
 * This module is the arithmetic only — no React, so every rule is unit-tested:
 *   • one clamp used by BOTH the value and the buttons;
 *   • `canStep` is derived from the same clamped value the screen shows;
 *   • a hold repeats every 120 ms after 400 ms.
 *
 * The MINIMUM is always one hour and the MAXIMUM is whatever the selected slots
 * allow (lib/timeSlots.maxHoursForStart / postWizard.hoursCapOfSlots), so a day
 * can never run past 11:00 PM.
 */

/** The smallest bookable expected-hours value. */
export const HOURS_MIN = 1;

/** How long the −/+ must be held before it starts repeating. */
export const HOLD_FIRST_DELAY_MS = 400;

/** The gap between two repeat steps while held. */
export const HOLD_REPEAT_MS = 120;

/** Whole hours inside [min, max]; NaN/unusable input becomes the minimum. */
export function clampHoursValue(
  value: number | string | null | undefined,
  max: number,
  min: number = HOURS_MIN
): number {
  const floor = Math.max(1, Math.floor(Number.isFinite(min) ? (min as number) : HOURS_MIN));
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length > 0
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) return floor;
  const ceiling = Math.max(floor, Math.floor(Number.isFinite(max) ? max : floor));
  return Math.min(ceiling, Math.max(floor, Math.round(parsed)));
}

/** May the value move in this direction? `+` only fails AT the maximum. */
export function canStepHours(
  value: number,
  direction: -1 | 1,
  max: number,
  min: number = HOURS_MIN
): boolean {
  const current = clampHoursValue(value, max, min);
  const floor = Math.max(1, Math.floor(Number.isFinite(min) ? min : HOURS_MIN));
  const ceiling = Math.max(floor, Math.floor(Number.isFinite(max) ? max : floor));
  return direction === 1 ? current < ceiling : current > floor;
}

/** The next value for one tap, clamped. A step never returns an out-of-range number. */
export function stepHoursValue(
  value: number,
  direction: -1 | 1,
  max: number,
  min: number = HOURS_MIN
): number {
  const current = clampHoursValue(value, max, min);
  if (!canStepHours(current, direction, max, min)) return current;
  return clampHoursValue(current + direction, max, min);
}

/**
 * The delay before the next repeat step. 400 ms before the first repeat, then
 * the steady 120 ms cadence. Kept as a function so the component and its test
 * read the same constant.
 */
export function repeatDelayMs(elapsedMs: number): number {
  return elapsedMs < HOLD_FIRST_DELAY_MS ? HOLD_FIRST_DELAY_MS - elapsedMs : HOLD_REPEAT_MS;
}
