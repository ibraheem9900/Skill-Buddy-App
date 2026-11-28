/**
 * lib/apiUnits — scaled API values → display values.
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import {
  countdownClock,
  decimalOf,
  euroFromCents,
  formatDistance,
  formatEuro,
  humanizeSeconds,
  kmFromMetres,
  minutesFromSeconds,
} from '../apiUnits';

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

/* ── cents → euro ─────────────────────────────────────────────────────────── */
eq('5000 cents is 50 euro', euroFromCents(5000), 50);
eq('2550 cents keeps the decimals', euroFromCents(2550), 25.5);
eq('null cents is null, not 0', euroFromCents(null), null);
eq('undefined cents is null', euroFromCents(undefined), null);
eq('NaN cents is null', euroFromCents(Number.NaN), null);

/* ── metres → km ──────────────────────────────────────────────────────────── */
eq('1500 m is 1.5 km', kmFromMetres(1500), 1.5);
eq('400 m rounds to 0.4', kmFromMetres(400), 0.4);
eq('negative metres is null', kmFromMetres(-1), null);
eq('null metres is null', kmFromMetres(null), null);

/* ── seconds → human ──────────────────────────────────────────────────────── */
const s45 = humanizeSeconds(45);
eq('45 s stays seconds', s45?.unit, 'second');
eq('45 s keeps 45', s45?.amount, 45);
const s90 = humanizeSeconds(90);
eq('90 s becomes minutes', s90?.unit, 'minute');
eq('90 s is 2 min (rounded)', s90?.amount, 2);
const s7200 = humanizeSeconds(7200);
eq('2 h becomes hours', s7200?.unit, 'hour');
eq('2 h is 2', s7200?.amount, 2);
eq('null seconds is null', humanizeSeconds(null), null);
eq('negative seconds is null', humanizeSeconds(-5), null);
eq('minutesFromSeconds rounds up', minutesFromSeconds(61), 2);
eq('minutesFromSeconds of 0 is 0', minutesFromSeconds(0), 0);

/* ── countdown ────────────────────────────────────────────────────────────── */
eq('a full window reads m:ss', countdownClock(125), '2:05');
eq('a single-digit second is padded', countdownClock(65), '1:05');
eq('an expired window never goes negative', countdownClock(-30), '0:00');
eq('a missing window reads 0:00', countdownClock(null), '0:00');

/* ── decimal strings ──────────────────────────────────────────────────────── */
eq('a decimal string parses', decimalOf('12.34'), 12.34);
eq('an integer string parses', decimalOf('12'), 12);
eq('a number passes through', decimalOf(12.5), 12.5);
eq('an empty string is null', decimalOf(''), null);
eq('a decimal comma is null', decimalOf('12,34'), null);
eq('garbage is null', decimalOf('abc'), null);
eq('null is null', decimalOf(null), null);

/* ── locale formatting (stable in plain node) ─────────────────────────────── */
const euro = formatEuro('25.50', 'en-GB');
check('euro formatting produces a currency string', typeof euro === 'string' && euro.includes('25'));
eq('garbage money is null', formatEuro('abc', 'en-GB'), null);
const dist = formatDistance(1250, 'en-GB');
check('distance formatting produces a string', typeof dist === 'string' && dist.length > 0);
eq('negative distance is null', formatDistance(-5, 'en-GB'), null);

console.log(`apiUnits: ${passed}/${passed + failures.length} assertions passed`);
