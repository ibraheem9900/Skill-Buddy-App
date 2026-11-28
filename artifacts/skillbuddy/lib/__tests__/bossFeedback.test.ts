/**
 * Boss-feedback rules (P1-A / P1-B / P1-C / P2 / P3-C).
 *
 * These are the decisions the screens must NOT invent on their own:
 *   - when a Day card may be deleted and how days renumber;
 *   - the Edit Job dirty check (the "No changes yet" bug);
 *   - when "Place a new bid" is offered after a REJECTED / WITHDRAWN bid, and
 *     the honest footer line for a decided bid;
 *   - the shared 7-day strip's single-selection mode;
 *   - the profile stat formatting (credit score, monthly income).
 *
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import {
  MIN_MULTI_DAYS,
  canDeleteDay,
  dayDeleteBlockKey,
  renumberDays,
  nextFreeDayKey,
  dayLabel,
  normalizeDescription,
  normalizeSlots,
  sameSlots,
  sameDay,
  diffDays,
  jobEditHasChanges,
  normalizeAnytime,
  canPlaceNewBid,
  newBidBlockKey,
  bidOutcomeKey,
  toggleDaySelection,
  defaultDayKey,
  formatCount,
  formatCreditScore,
  formatMonthlyIncome,
  currentMonthKey,
  dayWindowKeys,
  STAT_PLACEHOLDER,
  type EditableDay,
} from '../bossFeedback';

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

/* ══════════════════════════════════════ P1-A — days ═══════════════════ */

eq('a multiple-day job keeps at least two days', MIN_MULTI_DAYS, 2);

/* Delete gates. */
eq('a 3-day job may delete a day', canDeleteDay(3, true), true);
eq('a 2-day job may NOT delete a day', canDeleteDay(2, true), false);
eq('a single-day job may NOT delete its only day', canDeleteDay(1, false), false);
eq('zero days is never deletable', canDeleteDay(0, true), false);
eq('the 2-day refusal names the rule', dayDeleteBlockKey(2, true), 'editday_err_min_days');
eq('the single-day refusal names its rule', dayDeleteBlockKey(1, false), 'editday_err_single_day');
eq('an allowed delete has no refusal', dayDeleteBlockKey(4, true), null);

/* Renumbering follows the calendar, never the insertion order. */
const renumbered = renumberDays([
  { date: '2026-11-26', key: 'c' },
  { date: '2026-11-24', key: 'a' },
  { date: '2026-11-25', key: 'b' },
]);
eq('days are sorted by date', renumbered.map((day) => day.key), ['a', 'b', 'c']);
eq('Day 1 is the earliest date', renumbered[0].dayNumber, 1);
eq('Day 2 follows', renumbered[1].dayNumber, 2);
eq('Day 3 is the latest', renumbered[2].dayNumber, 3);

const withDraft = renumberDays([
  { date: null, key: 'draft' },
  { date: '2026-11-25', key: 'b' },
]);
eq('a dated day still comes first', withDraft[0].key, 'b');
eq('an undated draft day sorts last', withDraft[1].key, 'draft');
eq('renumbering is stable for equal dates', renumberDays([
  { date: '2026-11-25', key: 'x' },
  { date: '2026-11-25', key: 'y' },
]).map((day) => day.key), ['x', 'y']);
eq('Day labels are always "Day N"', dayLabel(3), 'Day 3');

/* Add-day date pick. */
eq('the first unused day of the window is offered', nextFreeDayKey(
  ['2026-11-24', '2026-11-25'],
  ['2026-11-24', '2026-11-25', '2026-11-26']
), '2026-11-26');
eq('a full window offers nothing', nextFreeDayKey(
  ['2026-11-24', '2026-11-25'],
  ['2026-11-24', '2026-11-25']
), null);
eq('a draft (undated) day does not consume a date', nextFreeDayKey(
  [null, '2026-11-25'],
  ['2026-11-24', '2026-11-25']
), '2026-11-24');

/* ══════════════════════════════════════ P1-B — the dirty check ═════════ */

eq('description is trimmed and collapsed', normalizeDescription('  I have   added\n new details.  '), 'I have added new details.');
eq('a missing description normalises to empty', normalizeDescription(null), '');
eq('slots are a set', normalizeSlots(['11_14', '08_11', '08_11']), ['08_11', '11_14']);
eq('an undefined slot list is empty', normalizeSlots(null), []);
eq('slot order does not matter', sameSlots(['11_14', '08_11'], ['08_11', '11_14']), true);
eq('a different slot set matters', sameSlots(['08_11'], ['08_11', '11_14']), false);
eq('anytime is always alone', normalizeAnytime(['anytime', '08_11']), ['anytime']);
eq('normal slots survive as a set', normalizeAnytime(['11_14', '08_11']), ['08_11', '11_14']);

const baseDay: EditableDay = { date: '2026-11-24', slots: ['08_11'], expectedHours: 3, note: '' };
const base = { description: 'Party organiser', days: [baseDay] };

eq('an untouched form has no changes', jobEditHasChanges(base, {
  description: 'Party organiser',
  days: [{ ...baseDay }],
}), false);

eq('a description-only edit IS a change', jobEditHasChanges(base, {
  description: 'I have added new details.',
  days: [{ ...baseDay }],
}), true);

eq('whitespace-only differences are NOT a change', jobEditHasChanges(base, {
  description: '  Party   organiser ',
  days: [{ ...baseDay }],
}), false);

eq('a slots-only edit IS a change', jobEditHasChanges(base, {
  description: 'Party organiser',
  days: [{ ...baseDay, slots: ['11_14'] }],
}), true);

eq('re-picking the same slots in another order is NOT a change', jobEditHasChanges(
  { description: 'x', days: [{ ...baseDay, slots: ['08_11', '11_14'] }] },
  { description: 'x', days: [{ ...baseDay, slots: ['11_14', '08_11'] }] }
), false);

eq('an hours-only edit IS a change', jobEditHasChanges(base, {
  description: 'Party organiser',
  days: [{ ...baseDay, expectedHours: 5 }],
}), true);

eq('a note-only edit IS a change', jobEditHasChanges(base, {
  description: 'Party organiser',
  days: [{ ...baseDay, note: 'Bring a ladder' }],
}), true);

eq('adding a day IS a change', jobEditHasChanges(base, {
  description: 'Party organiser',
  days: [{ ...baseDay }, { date: '2026-11-25', slots: ['08_11'], expectedHours: 2, note: '' }],
}), true);

eq('deleting a day IS a change', jobEditHasChanges(
  { description: 'Party organiser', days: [baseDay, { date: '2026-11-25', slots: ['08_11'], expectedHours: 2, note: '' }] },
  base
), true);

eq('the day diff names the added date', diffDays(base.days, [
  ...base.days,
  { date: '2026-11-25', slots: ['08_11'], expectedHours: 2, note: '' },
]).added, ['2026-11-25']);
eq('the day diff names the removed date', diffDays([
  ...base.days,
  { date: '2026-11-25', slots: ['08_11'], expectedHours: 2, note: '' },
], base.days).removed, ['2026-11-25']);
eq('the day diff names the changed date', diffDays(base.days, [
  { ...baseDay, expectedHours: 9 },
]).changed, ['2026-11-24']);
eq('an unchanged day list has an empty diff', diffDays(base.days, base.days), { added: [], removed: [], changed: [] });
eq('sameDay ignores hour string noise', sameDay(baseDay, { ...baseDay, expectedHours: '3' as unknown as number }), true);

/* ══════════════════════════════════════ P1-C — a new bid ═══════════════ */

const openJob = { is_bidding_open: true, status: 'OPEN', assigned_provider_id: null };

eq('a REJECTED bid + open window → a new bid is offered', canPlaceNewBid({ status: 'REJECTED' }, openJob, 'PROVIDER'), true);
eq('a WITHDRAWN bid + open window → a new bid is offered', canPlaceNewBid({ status: 'WITHDRAWN' }, openJob, 'PROVIDER'), true);
eq('a PENDING bid hides it', canPlaceNewBid({ status: 'PENDING' }, openJob, 'PROVIDER'), false);
eq('an ACCEPTED bid hides it', canPlaceNewBid({ status: 'ACCEPTED' }, openJob, 'PROVIDER'), false);
eq('a closed window hides it', canPlaceNewBid({ status: 'REJECTED' }, { ...openJob, is_bidding_open: false }, 'PROVIDER'), false);
eq('an assigned job hides it', canPlaceNewBid({ status: 'REJECTED' }, { ...openJob, assigned_provider_id: 42 }, 'PROVIDER'), false);
eq('the CLIENT role never sees it', canPlaceNewBid({ status: 'REJECTED' }, openJob, 'CLIENT'), false);
eq('no bid means no button', canPlaceNewBid(null, openJob, 'PROVIDER'), false);
eq('no job means no button', canPlaceNewBid({ status: 'REJECTED' }, null, 'PROVIDER'), false);
eq(
  'an OPEN job with no explicit flag falls back to the deadline',
  canPlaceNewBid({ status: 'REJECTED' }, { status: 'OPEN', assigned_provider_id: null, bidding_ends_at: '2099-01-01T00:00:00Z' }, 'PROVIDER'),
  true
);

eq('the assigned reason is named', newBidBlockKey({ status: 'REJECTED' }, { ...openJob, assigned_provider_id: 7 }, 'PROVIDER'), 'jobd_bid_new_assigned');
eq('the closed reason is named', newBidBlockKey({ status: 'REJECTED' }, { ...openJob, is_bidding_open: false }, 'PROVIDER'), 'jobd_bid_new_closed');
eq('no reason when the button is shown', newBidBlockKey({ status: 'REJECTED' }, openJob, 'PROVIDER'), null);

/* The footer line: only a job that really went elsewhere may say so. */
eq('a declined bid on an open job says the client declined it', bidOutcomeKey({ status: 'REJECTED' }, { assigned_provider_id: null }), 'jobd_bid_next_declined');
eq('a rejected bid on an assigned job says another provider was chosen', bidOutcomeKey({ status: 'REJECTED' }, { assigned_provider_id: 12 }), 'jobd_bid_next_rejected');
eq('a withdrawn bid keeps its own line', bidOutcomeKey({ status: 'WITHDRAWN' }, { assigned_provider_id: 12 }), 'jobd_bid_next_withdrawn');
eq('a pending bid keeps its own line', bidOutcomeKey({ status: 'PENDING' }, { assigned_provider_id: null }), 'jobd_bid_next_pending');
eq('an unknown status has no line', bidOutcomeKey({ status: 'MYSTERY' }, { assigned_provider_id: null }), null);
eq('no bid has no line', bidOutcomeKey(null, null), null);

/* ══════════════════════════════════════ P2 — the shared strip ═════════ */

eq('single mode replaces the choice', toggleDaySelection(['2026-11-24'], '2026-11-25', 1), ['2026-11-25']);
eq('single mode re-tapping keeps the only day', toggleDaySelection(['2026-11-24'], '2026-11-24', 1), ['2026-11-24']);
eq('single mode always leaves exactly one', toggleDaySelection([], '2026-11-26', 1).length, 1);
eq('multi mode adds a day', toggleDaySelection(['2026-11-24'], '2026-11-25', 7), ['2026-11-24', '2026-11-25']);
eq('multi mode removes a day', toggleDaySelection(['2026-11-24', '2026-11-25'], '2026-11-24', 7), ['2026-11-25']);
eq('multi mode never drops the last day', toggleDaySelection(['2026-11-24'], '2026-11-24', 7), ['2026-11-24']);
eq('multi mode stops at the maximum', toggleDaySelection(
  ['a', 'b'],
  'c',
  2
), ['a', 'b']);
eq('the default day is the first available', defaultDayKey(
  ['2026-11-24', '2026-11-25'],
  (key) => key !== '2026-11-24'
), '2026-11-25');
eq('the default day is today when today works', defaultDayKey(
  ['2026-11-24', '2026-11-25'],
  () => true
), '2026-11-24');
eq('a window with nothing available still selects the first day', defaultDayKey(
  ['2026-11-24'],
  () => false
), '2026-11-24');

/* ══════════════════════════════════════ P3-C — stat formatting ════════ */

eq('a missing count is an em dash', formatCount(null), STAT_PLACEHOLDER);
eq('an unusable count is an em dash', formatCount('abc'), STAT_PLACEHOLDER);
eq('a count is formatted', formatCount(1250), '1,250');
eq('a numeric string count is accepted', formatCount('12'), '12');

eq('a client with no credit points shows 0', formatCreditScore(null), '0');
eq('credit points are a plain number', formatCreditScore(250), '250');
eq('a numeric string of credit points works', formatCreditScore('1250'), '1,250');

eq('no income yet is €0', formatMonthlyIncome(0), '€0');
eq('a null income is €0', formatMonthlyIncome(null), '€0');
eq('a whole euro amount has no decimals', formatMonthlyIncome(125000), '€1,250');
eq('cents are shown to two places', formatMonthlyIncome(125050), '€1,250.50');
eq('a small amount keeps its cents', formatMonthlyIncome(5), '€0.05');
eq('a negative amount keeps its sign', formatMonthlyIncome(-125050), '-€1,250.50');

eq('the month key is the Tallinn calendar month', currentMonthKey(new Date('2026-11-30T22:30:00Z')), '2026-12');
eq('a mid-month instant is its own month', currentMonthKey(new Date('2026-11-24T10:00:00Z')), '2026-11');

const windowKeys = dayWindowKeys(new Date(2026, 10, 24), 7);
eq('the window has seven days', windowKeys.length, 7);
eq('the window starts today', windowKeys[0], '2026-11-24');
eq('the window ends six days later', windowKeys[6], '2026-11-30');

check('month key formatting has a dash', /^\d{4}-\d{2}$/.test(currentMonthKey(new Date())));

/* ------------------------------------------------------------------ report */

export const summary = { passed, total: passed + failures.length };
console.log(`bossFeedback: ${summary.passed}/${summary.total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
}
