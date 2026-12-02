import {
  MAX_TASK_DENIALS,
  countDenials,
  denialUsage,
} from '../denialLimit';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

eq('two denials are allowed', MAX_TASK_DENIALS, 2);

/* ── Counting ─────────────────────────────────────────────────────────────── */

eq('no list is zero denials', countDenials(null), 0);
eq('undefined is zero denials', countDenials(undefined), 0);
eq('an empty list is zero', countDenials([]), 0);
eq('null rows are skipped', countDenials([null, undefined]), 0);
eq('one denial', countDenials([{ kind: 'DENIAL' }]), 1);
eq('disputes are not denials', countDenials([{ kind: 'DISPUTE' }]), 0);
eq(
  'mixed rows count only denials',
  countDenials([{ kind: 'DENIAL' }, { kind: 'DISPUTE' }, { kind: 'DENIAL' }]),
  2
);
eq('lowercase kind counts', countDenials([{ kind: 'denial' }]), 1);
eq('padded kind counts', countDenials([{ kind: ' Denial ' }]), 1);
eq('unknown kind is ignored', countDenials([{ kind: 'SOMETHING' }]), 0);
eq('a missing kind is ignored', countDenials([{}, { kind: null }]), 0);

/* ── Usage ────────────────────────────────────────────────────────────────── */

const fresh = denialUsage([]);
eq('fresh: nothing used', fresh.used, 0);
eq('fresh: full allowance remaining', fresh.remaining, 2);
eq('fresh: not reached', fresh.reached, false);

const once = denialUsage([{ kind: 'DENIAL' }]);
eq('once: one used', once.used, 1);
eq('once: one remaining', once.remaining, 1);
eq('once: not reached', once.reached, false);

const twice = denialUsage([{ kind: 'DENIAL' }, { kind: 'DENIAL' }]);
eq('twice: two used', twice.used, 2);
eq('twice: none remaining', twice.remaining, 0);
eq('twice: the limit is reached', twice.reached, true);

const thrice = denialUsage([
  { kind: 'DENIAL' },
  { kind: 'DENIAL' },
  { kind: 'DENIAL' },
]);
eq('a third denial is still counted', thrice.used, 3);
eq('remaining never goes negative', thrice.remaining, 0);
eq('still reached past the limit', thrice.reached, true);

const custom = denialUsage([{ kind: 'DENIAL' }], 1);
eq('a custom limit is honoured', custom.limit, 1);
eq('a custom limit can be reached', custom.reached, true);

const badLimit = denialUsage([], 0);
eq('a zero limit falls back to two', badLimit.limit, 2);
eq('a NaN limit falls back to two', denialUsage([], NaN).limit, 2);

if (failures.length > 0) {
  for (const failure of failures) console.log(`✗ denialLimit: ${failure}`);
}
console.log(`denialLimit: ${passed}/${passed + failures.length} assertions passed`);
