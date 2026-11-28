/**
 * Round-2 boss feedback — navigation and date modes (items 3 and 6).
 *
 *   • the back button ALWAYS does something: back with history, Jobs tab without
 *     it (the case that made the Job Details button feel dead);
 *   • urgent single-day → Today/Tomorrow, regular single-day → the 7-day strip,
 *     multi-day unchanged;
 *   • the date validators each mode needs.
 */
import { BACK_FALLBACK_HREF, resolveBackAction } from '../backNavigation';
import {
  isInWeekWindow,
  isSingleSelectStrip,
  isUrgentDateAllowed,
  scheduleModeFor,
  singleDayDateError,
  urgentDayKeys,
  urgentDayOptions,
} from '../dateSelection';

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

/* ── Back navigation ──────────────────────────────────────────────────────── */

eq('history → go back', resolveBackAction(true), 'back');
eq('no history → Jobs tab', resolveBackAction(false), 'jobs-tab');
eq('an unknown navigator → Jobs tab (never a silent no-op)', resolveBackAction(undefined), 'jobs-tab');
eq('null → Jobs tab', resolveBackAction(null), 'jobs-tab');
eq('the fallback is the Jobs tab', BACK_FALLBACK_HREF, '/(tabs)/jobs');

/* ── The urgent / regular switch ──────────────────────────────────────────── */

eq('urgent single-day uses Today/Tomorrow', scheduleModeFor('urgent', 'one_time'), 'urgent-two-days');
eq('URGENT in capitals still matches', scheduleModeFor('URGENT', 'one_time'), 'urgent-two-days');
eq('regular single-day uses the 7-day strip', scheduleModeFor('regular', 'one_time'), 'single-week');
eq('a missing request type is regular', scheduleModeFor(null, 'one_time'), 'single-week');
eq('multi-day keeps the multi-select strip', scheduleModeFor('regular', 'multi_day'), 'multi-week');
eq('urgent multi-day is not a real mode; multi wins', scheduleModeFor('urgent', 'multi_day'), 'multi-week');
eq('only the single-day strip is single-select', isSingleSelectStrip('single-week'), true);
eq('the urgent pair is not a strip', isSingleSelectStrip('urgent-two-days'), false);
eq('the multi strip is not single-select', isSingleSelectStrip('multi-week'), false);

/* ── Urgent dates: today or tomorrow only ─────────────────────────────────── */

const now = new Date(2026, 10, 26, 7, 30); // Thu 26 Nov 2026, 07:30 local
eq('the urgent window is today + tomorrow', urgentDayKeys(now), {
  today: '2026-11-26',
  tomorrow: '2026-11-27',
});
eq('the two options carry their date keys', urgentDayOptions(now), [
  { key: 'today', dateKey: '2026-11-26' },
  { key: 'tomorrow', dateKey: '2026-11-27' },
]);
eq('today is allowed for urgent', isUrgentDateAllowed('2026-11-26', now), true);
eq('tomorrow is allowed for urgent', isUrgentDateAllowed('2026-11-27', now), true);
eq('the day after tomorrow is NOT allowed for urgent', isUrgentDateAllowed('2026-11-28', now), false);
eq('yesterday is NOT allowed for urgent', isUrgentDateAllowed('2026-11-25', now), false);
eq('a malformed key is NOT allowed', isUrgentDateAllowed('26/11/2026', now), false);

/* ── Regular single-day dates: a real date inside the next 7 days ─────────── */

eq('today is inside the week window', isInWeekWindow('2026-11-26', now), true);
eq('day six is inside the week window', isInWeekWindow('2026-12-02', now), true);
eq('day seven is outside the week window', isInWeekWindow('2026-12-03', now), false);
eq('yesterday is outside the window', isInWeekWindow('2026-11-25', now), false);
eq('a real calendar date is required', isInWeekWindow('2026-02-31', now), false);
eq('a bare number is not a date', isInWeekWindow('20261126', now), false);

/* ── The per-mode validation the screens call ─────────────────────────────── */

eq('urgent today passes', singleDayDateError('2026-11-26', 'urgent-two-days', now), null);
eq('urgent tomorrow passes', singleDayDateError('2026-11-27', 'urgent-two-days', now), null);
eq(
  'urgent in three days fails',
  singleDayDateError('2026-11-29', 'urgent-two-days', now),
  'post_err_time_past'
);
eq('regular inside the week passes', singleDayDateError('2026-11-30', 'single-week', now), null);
eq(
  'regular beyond the week fails',
  singleDayDateError('2026-12-10', 'single-week', now),
  'post_err_time_past'
);
eq(
  'no date chosen asks for one',
  singleDayDateError(null, 'single-week', now),
  'post_err_date_required'
);
eq('a multi-day list is not validated here', singleDayDateError('2026-12-10', 'multi-week', now), null);

check('every mobile mode resolves to exactly one date control', new Set([
  scheduleModeFor('urgent', 'one_time'),
  scheduleModeFor('regular', 'one_time'),
  scheduleModeFor('regular', 'multi_day'),
]).size === 3);

/* ── report ───────────────────────────────────────────────────────────────── */

export const summary = { passed, total: passed + failures.length };
console.log(`round2Navigation: ${summary.passed}/${summary.total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  throw new Error(`${failures.length} round2Navigation assertion(s) failed`);
}
