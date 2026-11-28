/**
 * Round-2 boss feedback — Expected hours (items 4 and 5).
 *
 *   • the shared stepper: clamping, rapid taps, a changing maximum, repeat timing;
 *   • the 11 PM rule: the boss's own slot → max-hours table;
 *   • provider arrival: inside the slot, before 11 PM, later than "now" today.
 *
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import {
  HOLD_FIRST_DELAY_MS,
  HOLD_REPEAT_MS,
  HOURS_MIN,
  canStepHours,
  clampHoursValue,
  repeatDelayMs,
  stepHoursValue,
} from '../hoursStepper';
import {
  DAY_END,
  arrivalViolation,
  arrivalWindow,
  hasValidArrival,
  lastArrivalFor,
  latestStartOf,
  maxHoursForSlots,
} from '../hoursFit';

let passed = 0;
const failures: string[] = [];

function eq(label: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) {
    passed += 1;
  } else {
    failures.push(`${label} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);
  }
}
function check(label: string, ok: boolean) {
  if (ok) passed += 1;
  else failures.push(label);
}

/* ── The stepper: clamping ────────────────────────────────────────────────── */

eq('the minimum is one hour', HOURS_MIN, 1);
eq('a value above the cap is clamped down', clampHoursValue(15, 3), 3);
eq('a value below the minimum is raised', clampHoursValue(0, 15), 1);
eq('a negative value becomes one', clampHoursValue(-4, 15), 1);
eq('a fractional value is rounded', clampHoursValue(4.6, 15), 5);
eq('NaN becomes the minimum', clampHoursValue(Number.NaN, 15), 1);
eq('a null becomes the minimum', clampHoursValue(null, 15), 1);
eq('a value inside the range survives', clampHoursValue(9, 15), 9);
eq('a broken maximum never goes below one', clampHoursValue(9, Number.NaN), 1);

/* ── The stepper: button availability ─────────────────────────────────────── */

eq('minus is disabled at one', canStepHours(1, -1, 15), false);
eq('minus works above one', canStepHours(2, -1, 15), true);
eq('plus is disabled AT the maximum', canStepHours(15, 1, 15), false);
eq('plus works one below the maximum', canStepHours(14, 1, 15), true);
eq('an 11-hour value is NOT at a 15-hour maximum', canStepHours(11, 1, 15), true);

/* ── The stepper: stepping, repeated taps, a changing maximum ─────────────── */

eq('one plus step adds exactly one', stepHoursValue(11, 1, 15), 12);
eq('one minus step removes exactly one', stepHoursValue(11, -1, 15), 10);
eq('plus never passes the maximum', stepHoursValue(15, 1, 15), 15);
eq('minus never passes the minimum', stepHoursValue(1, -1, 15), 1);

let repeated = 3;
for (let i = 0; i < 100; i += 1) repeated = stepHoursValue(repeated, 1, 9);
eq('100 rapid plus taps stop exactly at the maximum', repeated, 9);

let lowered = 15;
for (let i = 0; i < 100; i += 1) lowered = stepHoursValue(lowered, -1, 15);
eq('100 rapid minus taps stop exactly at one', lowered, 1);

// A maximum that changes while the user is stepping: the value is re-clamped by
// the SAME function, so the number on screen and the disabled state can never
// disagree (the old bug showed 11 with a disabled +).
eq('a lowered maximum clamps the displayed value', clampHoursValue(11, 3), 3);
eq('and then plus is correctly disabled', canStepHours(clampHoursValue(11, 3), 1, 3), false);
eq('a raised maximum re-enables plus', canStepHours(clampHoursValue(11, 5), 1, 15), true);

/* ── The stepper: hold timing ─────────────────────────────────────────────── */

eq('the first repeat waits 400 ms', HOLD_FIRST_DELAY_MS, 400);
eq('repeats are 120 ms apart', HOLD_REPEAT_MS, 120);
eq('no repeat before the first delay', repeatDelayMs(0), 400);
eq('the delay counts down while held', repeatDelayMs(250), 150);
eq('after the delay the cadence is steady', repeatDelayMs(900), 120);

/* ── The 11 PM rule: the boss's table ─────────────────────────────────────── */

eq('the day ends at 23:00', DAY_END, 23 * 60);
eq('only 8–11 AM → 15 hours', maxHoursForSlots([8 * 60]), 15);
eq('11 AM–2 PM → 12 hours', maxHoursForSlots([11 * 60]), 12);
eq('2–5 PM → 9 hours', maxHoursForSlots([14 * 60]), 9);
eq('5–8 PM → 6 hours', maxHoursForSlots([17 * 60]), 6);
eq('8–11 PM → 3 hours', maxHoursForSlots([20 * 60]), 3);
eq('Anytime (8 AM–11 PM) → 15 hours', maxHoursForSlots([8 * 60]), 15);
eq('8–11 AM + 8–11 PM → 3 hours (the LATEST start wins)', maxHoursForSlots([8 * 60, 20 * 60]), 3);
eq('the latest start is picked, not the earliest', latestStartOf([20 * 60, 8 * 60, 14 * 60]), 20 * 60);
eq('no slots means no cap', maxHoursForSlots([]), null);
eq('a slot starting at/after 11 PM has no cap', maxHoursForSlots([23 * 60]), null);

/* ── Provider arrival ─────────────────────────────────────────────────────── */

eq('a 3-hour job may arrive until 8 PM', lastArrivalFor(3), 20 * 60);
eq('the offered window is the slot, capped by the hours', arrivalWindow(8 * 60, 11 * 60, 3), {
  from: 8 * 60,
  to: 11 * 60,
});
eq('a long job shrinks the window from the end', arrivalWindow(17 * 60, 20 * 60, 6), {
  from: 17 * 60,
  to: 17 * 60,
});
eq('a slot too late for the job has no window', arrivalWindow(20 * 60, 23 * 60, 3), {
  from: 20 * 60,
  to: 20 * 60,
});

eq('a valid arrival is accepted', arrivalViolation(9 * 60, 8 * 60, 11 * 60, 3), null);
eq('an arrival before the slot is refused', arrivalViolation(7 * 60, 8 * 60, 11 * 60, 3), 'outside-slot');
eq('an arrival at the slot end is refused', arrivalViolation(11 * 60, 8 * 60, 11 * 60, 3), 'outside-slot');
eq(
  'an arrival past the slot is refused',
  arrivalViolation(13 * 60, 8 * 60, 11 * 60, 3),
  'outside-slot'
);
eq(
  'a today arrival already in the past is refused',
  arrivalViolation(8 * 60, 8 * 60, 11 * 60, 3, 9 * 60),
  'before-now'
);
eq(
  'a today arrival later than now is accepted',
  arrivalViolation(10 * 60, 8 * 60, 11 * 60, 3, 9 * 60),
  null
);
eq(
  'arrival + hours may not pass 11 PM',
  arrivalViolation(21 * 60, 20 * 60, 23 * 60, 3),
  'past-day-end'
);
eq(
  'a 3-hour job in the last slot can still start at 8 PM and end at 11 PM',
  hasValidArrival(20 * 60, 23 * 60, 3),
  true
);
eq(
  'a 4-hour job in the last slot has no valid arrival at all',
  hasValidArrival(20 * 60, 23 * 60, 4),
  false
);
eq('a 3-hour job in 8–11 AM still has arrivals', hasValidArrival(8 * 60, 11 * 60, 3), true);
eq('a slot with no future arrival today has none left', hasValidArrival(8 * 60, 11 * 60, 3, 10 * 60 + 45), false);

check('the repeat cadence is the boss\'s ~120 ms', HOLD_REPEAT_MS >= 100 && HOLD_REPEAT_MS <= 150);

/* ── report ───────────────────────────────────────────────────────────────── */

export const summary = { passed, total: passed + failures.length };
console.log(`round2Hours: ${summary.passed}/${summary.total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  throw new Error(`${failures.length} round2Hours assertion(s) failed`);
}
