import {
  ARRIVAL_RESPONSE_MINUTES,
  ARRIVAL_RESPONSE_MS,
  arrivalCountdownLabel,
  arrivalWindow,
} from '../arrivalWindow';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

const arrival = '2026-12-03T10:00:00Z';
const arrivedMs = Date.parse(arrival);

eq('the window is five minutes', ARRIVAL_RESPONSE_MINUTES, 5);
eq('the window in ms', ARRIVAL_RESPONSE_MS, 300_000);

const atStart = arrivalWindow(arrival, arrivedMs);
eq('arrival is read', atStart.arrivedAtMs, arrivedMs);
eq('deadline is arrival + 5 min', atStart.deadlineMs, arrivedMs + 300_000);
eq('five minutes remain', atStart.remainingMs, 300_000);
eq('not expired', atStart.expired, false);
eq('still awaiting the client', atStart.awaitingClient, true);
eq('label at the start', atStart.label, '05:00');

const midway = arrivalWindow(arrival, arrivedMs + 90_000);
eq('remaining midway', midway.remainingMs, 210_000);
eq('label midway', midway.label, '03:30');

const lastSecond = arrivalWindow(arrival, arrivedMs + 299_500);
eq('label in the last second', lastSecond.label, '00:00');
eq('not yet expired in the last second', lastSecond.expired, false);

const atDeadline = arrivalWindow(arrival, arrivedMs + 300_000);
eq('expired exactly at the deadline', atDeadline.expired, true);
eq('no longer awaiting at the deadline', atDeadline.awaitingClient, false);
eq('remaining clamps at zero', atDeadline.remainingMs, 0);

const late = arrivalWindow(arrival, arrivedMs + 900_000);
eq('still expired later', late.expired, true);
eq('remaining stays zero later', late.remainingMs, 0);

/* ── Undecided: never a countdown from a bad number ───────────────────────── */

for (const bad of [null, undefined, '', 'not-a-date']) {
  const state = arrivalWindow(bad, arrivedMs);
  eq(`no deadline for ${String(bad)}`, state.deadlineMs, null);
  eq(`not expired for ${String(bad)}`, state.expired, false);
  eq(`not awaiting for ${String(bad)}`, state.awaitingClient, false);
  eq(`no label for ${String(bad)}`, state.label, '');
}

eq('epoch ms is accepted', arrivalWindow(arrivedMs, arrivedMs).remainingMs, 300_000);
eq('NaN ms is undecided', arrivalWindow(NaN, arrivedMs).deadlineMs, null);

eq('label clamps at zero', arrivalCountdownLabel(-1), '00:00');
eq('label of junk', arrivalCountdownLabel(NaN), '00:00');
eq('label of a minute', arrivalCountdownLabel(60_000), '01:00');

if (failures.length > 0) {
  for (const failure of failures) console.log(`✗ arrivalWindow: ${failure}`);
  console.log(`arrivalWindow: ${passed}/${passed + failures.length} assertions passed`);
}
console.log(`arrivalWindow: ${passed}/${passed} assertions passed`);
