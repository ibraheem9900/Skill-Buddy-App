/**
 * lib/dayApi — the job-day note, the partial PATCH body and day numbering.
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import {
  DAY_NOTE_MAX,
  buildDayUpdate,
  dayNoteRemaining,
  dayNumberOf,
  hasDayUpdate,
  isDayNoteWithinLimit,
  isValidApiId,
  normalizeDayNote,
} from '../dayApi';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean) {
  if (ok) {
    passed += 1;
  } else {
    failures.push(label);
    console.log(`FAIL ${label}`);
  }
}

function eq<T>(label: string, actual: T, expected: T) {
  check(`${label} (got ${String(actual)}, want ${String(expected)})`, actual === expected);
}

/* ── the note ─────────────────────────────────────────────────────────────── */
eq('a note is trimmed', normalizeDayNote('  Gate code 1234  '), 'Gate code 1234');
eq('newlines are kept', normalizeDayNote('Line one\nLine two'), 'Line one\nLine two');
eq('CRLF becomes LF', normalizeDayNote('a\r\nb'), 'a\nb');
eq('control characters are stripped', normalizeDayNote('a\u0007b\u0000c'), 'abc');
eq('tabs survive as whitespace', normalizeDayNote('a\tb'), 'a\tb');
eq('three or more newlines collapse to two', normalizeDayNote('a\n\n\n\nb'), 'a\n\nb');
eq('an empty note is null', normalizeDayNote('   '), null);
eq('a non-string note is null', normalizeDayNote(null), null);
eq('a 500-character note is allowed', isDayNoteWithinLimit('x'.repeat(DAY_NOTE_MAX)), true);
eq('a 501-character note is rejected', isDayNoteWithinLimit('x'.repeat(DAY_NOTE_MAX + 1)), false);
eq('a blank note is always within limit', isDayNoteWithinLimit(''), true);
eq('the counter counts the normalised text', dayNoteRemaining('  abc  '), DAY_NOTE_MAX - 3);
eq('the counter never goes negative', dayNoteRemaining('x'.repeat(DAY_NOTE_MAX + 20)), 0);

/* ── ids ──────────────────────────────────────────────────────────────────── */
eq('a positive integer id is valid', isValidApiId(7), true);
eq('zero is not a valid id', isValidApiId(0), false);
eq('a fractional id is invalid', isValidApiId(1.5), false);
eq('a string id is invalid', isValidApiId('7'), false);
eq('null is invalid', isValidApiId(null), false);

/* ── the partial body ─────────────────────────────────────────────────────── */
const noteOnly = buildDayUpdate({ note: '  Ring the bell  ' });
eq('a note-only patch carries the note', noteOnly.note, 'Ring the bell');
eq('a note-only patch has no date', noteOnly.date, undefined);
eq('a note-only patch has no slots', noteOnly.time_slots, undefined);
check('a note-only patch counts as a change', hasDayUpdate(noteOnly));

const cleared = buildDayUpdate({ note: '   ' });
eq('an emptied note is sent as null (clears it)', cleared.note, null);

const slots = buildDayUpdate({ timeSlots: ['MORNING', 'MORNING', 'EVENING'] });
eq('slot codes are de-duplicated', (slots.time_slots ?? []).join(','), 'MORNING,EVENING');
eq('empty slot codes are dropped', (buildDayUpdate({ timeSlots: ['', 'MORNING'] }).time_slots ?? []).join(','), 'MORNING');

const untouched = buildDayUpdate({});
check('an empty input is not a change', !hasDayUpdate(untouched));
eq('an empty input sends nothing', Object.keys(untouched).length, 0);

const hours = buildDayUpdate({ expectedHours: 4 });
eq('expected hours pass through as a number', hours.expected_hours, 4);

const date = buildDayUpdate({ date: '2026-11-27' });
eq('the date passes through', date.date, '2026-11-27');

/* ── day numbering ────────────────────────────────────────────────────────── */
eq('day_number wins when present', dayNumberOf({ day_number: 3, sequence: 1 }, 0), 3);
eq('sequence is the fallback', dayNumberOf({ sequence: 2 }, 5), 2);
eq('the index is the last resort', dayNumberOf({}, 4), 5);
eq('a zero sequence falls back', dayNumberOf({ sequence: 0 }, 1), 2);

console.log(`dayApi: ${passed}/${passed + failures.length} assertions passed`);
