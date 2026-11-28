/**
 * round4Part2 — pure rules for Missing Components Part 2.
 * Run with: node lib/__tests__/.out/lib/__tests__/round4Part2.test.js
 */
import {
  CANCELLATION_FEE_CONFIG,
  formatFeeEur,
  hoursUntilStart,
  localCancellationFee,
  resolveCancellationNotice,
} from '../../lib/cancellationFee';
import { buildPlanCards, installmentPreview, payLaterDueDate } from '../../lib/paymentPlans';
import { HISTORY_STATUSES, historyStatusOf, mergeHistoryPages } from '../../lib/jobHistory';
import { approvedSkillServiceIds } from '../../lib/nearbyJobs';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) passed += 1;
  else failures.push(name);
}
const NOW = Date.parse('2026-11-26T12:00:00Z');
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();

/* ── cancellation fee tiers ─────────────────────────────────────────────── */
check('two tiers in one config', CANCELLATION_FEE_CONFIG.tiers.length === 2);
check('+30h → no fee', localCancellationFee(hoursUntilStart(at(30), NOW)) === null);
check('+24h → no fee (strict)', localCancellationFee(hoursUntilStart(at(24), NOW)) === null);
check('+23h59m → €5', localCancellationFee(hoursUntilStart(at(23 + 59 / 60), NOW))?.amountCents === 500);
check('+12h → €5 (strict)', localCancellationFee(hoursUntilStart(at(12), NOW))?.amountCents === 500);
check('+11h59m → €10', localCancellationFee(hoursUntilStart(at(11 + 59 / 60), NOW))?.amountCents === 1000);
check('+1h → €10', localCancellationFee(hoursUntilStart(at(1), NOW))?.amountCents === 1000);
check('already started → no local fee', localCancellationFee(hoursUntilStart(at(-1), NOW)) === null);
check('unknown start → no fee', localCancellationFee(hoursUntilStart(null, NOW)) === null);

const estimate = resolveCancellationNotice({ hoursLeft: 10 });
check('estimate labelled', estimate.source === 'estimate');
check('estimate is €10', estimate.amountCents === 1000);
check('estimate requires ack', estimate.requiresAcknowledgement === true);
check('€5 formatting', formatFeeEur(500) === '€5.00');

const backend = resolveCancellationNotice({
  quote: { charge_type: 'CANCELLATION_FEE', amount: '5.00', amount_due: '5.00', requires_acknowledgement: true },
  hoursLeft: 10,
});
check('backend wins over local table', backend.source === 'backend' && backend.amountCents === 500);
const backendNone = resolveCancellationNotice({ quote: { charge_type: 'NONE', amount: '0.00' }, hoursLeft: 1 });
check('backend NONE wins', backendNone.amountCents === null && backendNone.source === 'backend');
const backendPenalty = resolveCancellationNotice({
  quote: { charge_type: 'AFTER_START_PENALTY', amount: '5.00', amount_due: '5.00', requires_acknowledgement: true },
  hoursLeft: -1,
});
check('after-start penalty shown', backendPenalty.amountCents === 500);

/* ── payment plans ──────────────────────────────────────────────────────── */
const cards = buildPlanCards({
  amount: '120.00',
  options: [
    { method: 'INSTALLMENTS', available: true, number_of_installments: 3, amount_per_installment: '40.00', due_days: 30 },
    { method: 'PAY_NOW', available: true },
    { method: 'PAY_LATER', available: false, message: 'Requires 20 completed jobs', due_days: 30 },
  ],
});
check('three plans in order', cards.map((p) => p.method).join(',') === 'PAY_NOW,PAY_LATER,INSTALLMENTS');
check('pay now available', cards[0].available);
check('pay later disabled with backend reason', !cards[1].available && cards[1].reason === 'Requires 20 completed jobs');
check('installments available', cards[2].available && cards[2].installments === 3);
check('missing plan is disabled', buildPlanCards(null).every((p) => !p.available));

const preview = installmentPreview(cards[2], NOW);
check('three instalment rows', preview.length === 3);
check('first instalment amount', preview[0].amount === '40.00');
check('instalments 30 days apart', Date.parse(preview[1].dateIso) - Date.parse(preview[0].dateIso) === 30 * 86_400_000);
check('no preview without a plan', installmentPreview(null, NOW).length === 0);
const due = payLaterDueDate(cards[1], NOW);
check('pay later due date from due_days', due !== null && Date.parse(due) === NOW + 30 * 86_400_000);

/* ── job history ────────────────────────────────────────────────────────── */
check('closed is history', historyStatusOf('CLOSED') === 'CLOSED');
check('open is not history', historyStatusOf('OPEN') === null);
check('unknown is not history', historyStatusOf('SOMETHING_NEW') === null);
check('nine finished statuses', HISTORY_STATUSES.length === 9);

const merged = mergeHistoryPages([
  [
    { id: 1, status: 'CLOSED', created_at: '2026-11-01T10:00:00Z' },
    { id: 2, status: 'CANCELLED', created_at: '2026-11-20T10:00:00Z' },
  ],
  [
    { id: 1, status: 'CLOSED', created_at: '2026-11-01T10:00:00Z' },
    { id: 3, status: 'COMPLETED', created_at: '2026-11-10T10:00:00Z' },
  ],
]);
check('history de-duplicates', merged.length === 3);
check('history newest first', merged[0].id === 2 && merged[2].id === 1);

/* ── approved skills ────────────────────────────────────────────────────── */
const ids = approvedSkillServiceIds([
  { service_id: 5, is_active: true, is_verified: true },
  { service_id: 7, is_active: true, is_verified: false },
  { service_id: 9, is_active: false, is_verified: true },
  { service_id: 5, is_active: true, is_verified: true },
  { service_id: 0, is_active: true, is_verified: true },
]);
check('only approved + active skills', ids.length === 1 && ids[0] === 5);
check('no skills → empty list', approvedSkillServiceIds(null).length === 0);
check('pending skill is excluded', approvedSkillServiceIds([{ service_id: 3, is_active: true, is_verified: false }]).length === 0);

if (failures.length) {
  console.error(`✗ round4Part2: ${failures.length} failure(s)`);
  for (const failure of failures) console.error('  -', failure);
  throw new Error(`round4Part2: ${failures.length} failure(s)`);
}
console.log(`round4Part2: ${passed}/${passed} assertions passed`);
