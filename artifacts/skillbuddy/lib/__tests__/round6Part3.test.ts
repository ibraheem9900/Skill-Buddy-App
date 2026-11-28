/**
 * round6Part3 — the Part 3 rules:
 *   • Europe/Tallinn Monday–Sunday weeks (incl. DST and the Sunday 23:30 case)
 *   • integer-cent instalment splits (remainder on the last instalment)
 *   • wallet transaction-type → category mapping, unknown types included
 *   • pilot earning summary (pending / completed payouts / schedule)
 *   • suspension thresholds and the backend flag precedence
 *   • pilot access guards (role, profile, suspension, deep-link paths)
 *   • credit points (1 point = €0.10) and due statuses
 *   • "successful" history mapping and filtering
 *   • client public-profile states (data / new client / hidden)
 *
 * Run: node lib/__tests__/.out/lib/__tests__/round6Part3.test.js
 */
import {
  canGoToNextTallinnWeek,
  isInTallinnWeek,
  shiftTallinnWeek,
  tallinnDateKey,
  tallinnMidnightUtc,
  tallinnWeekEnd,
  tallinnWeekKey,
  tallinnWeekRange,
  tallinnWeekStart,
} from '../../lib/tallinnWeek';
import {
  PROVIDER_CATEGORIES_AVAILABLE,
  creditCategoryOf,
  creditRowsInCategory,
  providerCategoryOf,
  providerCategoryTotal,
  providerRowsInCategory,
  rowJobId,
  signedEuro,
} from '../../lib/walletCategories';
import { groupByTallinnWeek, payoutSummary } from '../../lib/payouts';
import { evaluateSuspension, isPilotBlocked, suspensionReasonKey } from '../../lib/suspension';
import {
  MIN_REVIEWS_FOR_SUSPENSION,
  SUSPENSION_RATING_THRESHOLD,
} from '../../constants/suspension';
import {
  isPilotOnlyRoute,
  normalizePath,
  pilotAccessFor,
  pilotAccessRedirect,
  shouldRequestPilotFeed,
} from '../../lib/pilotAccess';
import { buildInstalmentSchedule, nextDueInstalment, scheduleSumsToTotal, splitCents } from '../../lib/instalments';
import { centsToPoints, dueStatus, pointsToCents, signedPoints, sumPoints } from '../../lib/creditPoints';
import {
  EXPIRED_STATUS_AVAILABLE,
  HISTORY_FILTERS,
  filterHistoryRows,
  isSuccessfulStatus,
  summarizeHistory,
} from '../../lib/jobHistory';
import {
  clientStats,
  clientDisplayName,
  clientInitial,
  clientProfileRoute,
  hasClientCard,
  ratingLabel,
} from '../../lib/clientPublicProfile';

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}
function check(label: string, condition: boolean) {
  eq(label, condition, true);
}

/* ── Tallinn weeks ───────────────────────────────────────────────────────── */

const MON = Date.parse('2026-11-23T09:00:00Z'); // Monday 11:00 in Tallinn (UTC+2)
eq('week start is Monday 00:00 Tallinn', tallinnDateKey(tallinnWeekStart(MON)), '2026-11-23');
eq('week start is midnight local', tallinnMidnightUtc(2026, 11, 23), tallinnWeekStart(MON));
eq(
  'a Sunday 23:30 belongs to the week that started on Monday',
  tallinnWeekKey(Date.parse('2026-11-29T21:30:00Z')), // Sun 23:30 Tallinn
  '2026-11-23'
);
eq(
  'a Monday 00:30 belongs to the NEW week',
  tallinnWeekKey(Date.parse('2026-11-29T22:30:00Z')), // Mon 00:30 Tallinn
  '2026-11-30'
);
eq('the week is [Mon, next Mon)', tallinnWeekEnd(tallinnWeekStart(MON)) - tallinnWeekStart(MON), 7 * 86_400_000);
check('an instant inside the week', isInTallinnWeek(MON, tallinnWeekStart(MON)));
check('the previous instant is outside', !isInTallinnWeek(tallinnWeekStart(MON) - 1, tallinnWeekStart(MON)));
eq('shifting a week forward moves the key by 7 days', tallinnDateKey(shiftTallinnWeek(tallinnWeekStart(MON), 1)), '2026-11-30');
eq('a future week is not navigable', canGoToNextTallinnWeek(tallinnWeekStart(MON), MON), false);

// DST: Europe/Tallinn springs forward on Sunday 2026-03-29 (23:00 → 00:00… the
// clock jumps 03:00 → 04:00 local), so that week is 167 hours long.
const springWeek = tallinnWeekStart(Date.parse('2026-03-25T12:00:00Z'));
eq('DST spring week starts Monday 2026-03-23', tallinnDateKey(springWeek), '2026-03-23');
eq('the spring-forward week is 167 hours', (tallinnWeekEnd(springWeek) - springWeek) / 3_600_000, 167);
// Autumn: Sunday 2026-10-25 (04:00 → 03:00), so that week is 169 hours long.
const autumnWeek = tallinnWeekStart(Date.parse('2026-10-22T12:00:00Z'));
eq('DST autumn week starts Monday 2026-10-19', tallinnDateKey(autumnWeek), '2026-10-19');
eq('the fall-back week is 169 hours', (tallinnWeekEnd(autumnWeek) - autumnWeek) / 3_600_000, 169);
eq('week range agrees with the start', tallinnWeekRange(MON).start, tallinnWeekStart(MON));
eq('unreadable timestamps do not invent a week', tallinnDateKey(NaN), '');

/* ── Integer-cent maths ─────────────────────────────────────────────────── */

eq('cents are integers', pointsToCents(7), 70);
eq('a tenth of a point is impossible', centsToPoints(75), 7);
eq('three-way split puts the remainder last', JSON.stringify(splitCents(1000, 3)), JSON.stringify([333, 333, 334]));
eq('split sums to the total', splitCents(2999, 3).reduce((a, b) => a + b, 0), 2999);
eq('a one-instalment split is the total', JSON.stringify(splitCents(500, 1)), JSON.stringify([500]));
eq('a nonsensical count is refused', splitCents(500, 0).length, 0);
eq('an absurd count is refused rather than invented', splitCents(500, 40).length, 0);
eq('signed euro keeps the sign', signedEuro(-500), '−€5.00');
eq('signed euro for a credit', signedEuro(1000), '+€10.00');
eq('unknown money is a dash', signedEuro(null), '—');
eq('signed points', signedPoints(-5), '−5');
eq('sum of points is integer', sumPoints([{ points: 5 }, { points: -2 }, { points: null }]), 3);

/* ── Wallet categories ──────────────────────────────────────────────────── */

eq('escrow release is earnings', providerCategoryOf('ESCROW_RELEASE'), 'earnings');
eq('cancellation compensation is its own credit', providerCategoryOf('CANCELLATION_COMPENSATION'), 'cancellation_credit');
eq('adjustment stays separate', providerCategoryOf('ADJUSTMENT'), 'adjustment');
eq('a future PENALTY type lands in penalties', providerCategoryOf('PENALTY'), 'penalty');
eq('an unknown type is never bucketed', providerCategoryOf('SOMETHING_NEW'), 'unknown');
eq('a null type is unknown', providerCategoryOf(null), 'unknown');
check('credits/rewards are not asserted available', !PROVIDER_CATEGORIES_AVAILABLE.has('payout'));

const providerRows = [
  { id: 1, transaction_type: 'ESCROW_RELEASE', amount: '30.00', created_at: '2026-11-24T10:00:00Z', reference_type: 'JOB', reference_id: 77 },
  { id: 2, transaction_type: 'CANCELLATION_COMPENSATION', amount: '5.00', created_at: '2026-11-25T10:00:00Z' },
  { id: 3, transaction_type: 'CANCELLATION_COMPENSATION', amount: '10.00', created_at: '2026-11-26T10:00:00Z' },
  { id: 4, transaction_type: 'ADJUSTMENT', amount: '-2.00', created_at: '2026-11-27T10:00:00Z' },
];
eq('earnings total in cents', providerCategoryTotal(providerRows, 'earnings', true).cents, 3000);
eq('cancellation credits sum exactly as returned', providerCategoryTotal(providerRows, 'cancellation_credit', true).cents, 1500);
eq('penalties cannot be answered by the live enum', providerCategoryTotal(providerRows, 'penalty', false).cents, null);
eq('refunds cannot be answered by the live enum', providerCategoryTotal(providerRows, 'refund', false).cents, null);
eq('the credit list keeps both rows', providerRowsInCategory(providerRows, 'cancellation_credit').length, 2);
eq('the credit list is newest first', providerRowsInCategory(providerRows, 'cancellation_credit')[0].id, 3);
eq('a row carries its job reference', rowJobId(providerRows[0]), 77);
eq('a row without a reference has none', rowJobId(providerRows[1]), null);
eq('credit EARNED maps', creditCategoryOf('EARNED'), 'earned');
eq('credit REFUND maps', creditCategoryOf('REFUND'), 'refunded');
eq('credit rows filter', creditRowsInCategory([{ transaction_type: 'REDEEMED', points: -5 }], 'redeemed').length, 1);

/* ── Payout summary + week grouping ─────────────────────────────────────── */

const wallet = { balance: '47.50', available_balance: '12.50', held_balance: '35.00' };
const summary = payoutSummary(wallet, providerRows);
eq('pending earnings come from held_balance', summary.pendingCents, 3500);
eq('available comes from available_balance', summary.availableCents, 1250);
eq('balance is parsed', summary.balanceCents, 4750);
eq('completed payouts are unavailable (no payout type)', summary.completedCents, null);
eq('completed payouts are flagged unavailable', summary.completedAvailable, false);
eq('no payout schedule is invented', summary.nextPayoutDate, null);
eq('pending jobs are not linked by the API', summary.pendingJobsAvailable, false);
const noHeld = payoutSummary({ balance: '1.00' }, []);
eq('a missing held_balance stays unknown', noHeld.pendingCents, null);

const groups = groupByTallinnWeek([
  ...providerRows,
  { transaction_type: 'ESCROW_RELEASE', amount: '99.00', created_at: '2026-11-17T10:00:00Z' }, // previous week
  { transaction_type: 'ESCROW_RELEASE', amount: '1.00', created_at: 'not-a-date' },
]);
eq('two Tallinn weeks are grouped', groups.length, 2);
eq('the newest week is first', groups[0].weekKey, '2026-11-23');
eq('the week total is signed cents', groups[0].totalCents, 3000 + 500 + 1000 - 200);
eq('the older week is second', groups[1].weekKey, '2026-11-16');

/* ── Suspension ────────────────────────────────────────────────────────── */

eq('the threshold is 4.0', SUSPENSION_RATING_THRESHOLD, 4);
eq('one review is enough (needs boss confirmation)', MIN_REVIEWS_FOR_SUSPENSION, 1);
eq('exactly 4.0 is NOT suspended', evaluateSuspension({ star_rating: 4, total_reviews: 5 }).suspended, false);
eq('3.99 IS suspended', evaluateSuspension({ star_rating: 3.99, total_reviews: 5 }).suspended, true);
eq('the reason names the rating rule', evaluateSuspension({ star_rating: 3.9, total_reviews: 2 }).source, 'rating');
eq('no reviews is NOT suspended', evaluateSuspension({ star_rating: 0, total_reviews: 0 }).suspended, false);
eq('a missing profile is not suspended', evaluateSuspension(null).suspended, false);
eq('an unreadable rating is not 0.0', evaluateSuspension({ star_rating: null, total_reviews: 5 }).suspended, false);
eq(
  'a backend flag wins over a good rating',
  evaluateSuspension({ is_suspended: true, star_rating: 4.9, total_reviews: 40 }).source,
  'backend_flag'
);
eq(
  'a SUSPENDED status also counts as a backend flag',
  evaluateSuspension({ current_status: { status: 'SUSPENDED' }, star_rating: 4.9, total_reviews: 9 }).suspended,
  true
);
check(
  'the recovery when the profile later reads 4.2',
  !evaluateSuspension({ is_suspended: false, star_rating: 4.2, total_reviews: 9 }).suspended
);
eq('a suspension blocks the provider role', isPilotBlocked({ suspended: true } as any, 'PROVIDER'), true);
eq('a suspension does not block the client role', isPilotBlocked({ suspended: true } as any, 'CLIENT'), false);
eq('the reason key is translatable', suspensionReasonKey({ reason: 'backend' } as any), 'susp_reason_backend');

/* ── Pilot access guards ───────────────────────────────────────────────── */

eq('the client role is redirected', pilotAccessFor({ role: 'CLIENT', profileStatus: 'ready' }), 'client_role');
eq('a provider without a profile joins the flow', pilotAccessFor({ role: 'PROVIDER', profileStatus: 'none' }), 'needs_profile');
eq('a suspended pilot is blocked', pilotAccessFor({ role: 'PROVIDER', profileStatus: 'ready', suspended: true }), 'suspended');
eq('a loaded profile is fine', pilotAccessFor({ role: 'PROVIDER', profileStatus: 'ready' }), 'ok');
eq('the join redirect is the pilot stepper', pilotAccessRedirect('needs_profile'), '/profile/create-provider');
eq('the client redirect is the tabs', pilotAccessRedirect('client_role'), '/(tabs)');
eq('a suspension renders instead of navigating', pilotAccessRedirect('suspended'), null);
check('the wallet route is pilot-only', isPilotOnlyRoute('/profile/wallet'));
check('a deep link to the wallet is caught', isPilotOnlyRoute('/profile/wallet?ref=deep-link'));
check('a deep link to the bid form is caught', isPilotOnlyRoute('/job/12/bid'));
check('job details are open to clients', !isPilotOnlyRoute('/job/12'));
check('earnings is pilot-only', isPilotOnlyRoute('/profile/earnings'));
eq('paths are normalised', normalizePath('/profile/wallet/?a=1'), '/profile/wallet');
eq(
  'no feed request for a client session',
  shouldRequestPilotFeed({ role: 'CLIENT', profileStatus: 'ready', approvedSkillCount: 3, hasLocation: true }),
  false
);
eq(
  'no feed request for a suspended pilot',
  shouldRequestPilotFeed({ role: 'PROVIDER', profileStatus: 'ready', suspended: true, approvedSkillCount: 3, hasLocation: true }),
  false
);
eq(
  'no feed request without an approved skill',
  shouldRequestPilotFeed({ role: 'PROVIDER', profileStatus: 'ready', approvedSkillCount: 0, hasLocation: true }),
  false
);
eq(
  'a ready pilot with a skill and a location may ask',
  shouldRequestPilotFeed({ role: 'PROVIDER', profileStatus: 'ready', approvedSkillCount: 1, hasLocation: true }),
  true
);

/* ── Instalments ───────────────────────────────────────────────────────── */

const schedule = buildInstalmentSchedule(
  { method: 'INSTALLMENTS', available: true, number_of_installments: 3, amount_per_installment: '10.00', due_days: 30 },
  { nowMs: Date.parse('2026-11-28T10:00:00Z'), totalAmount: '30.00' }
);
eq('three instalments', schedule.length, 3);
eq('the split sums to the invoice', schedule.reduce((sum, row) => sum + row.cents, 0), 3000);
eq('the remainder lands on the last row', schedule[2].cents, 1000);
check('the schedule sums to the total', scheduleSumsToTotal(schedule, '30.00'));
eq('rows start upcoming', schedule[0].status, 'upcoming');
eq('the next due row is the first', nextDueInstalment(schedule)?.index, 1);
eq('no plan means no schedule', buildInstalmentSchedule(null, { nowMs: 0 }).length, 0);
eq('a disabled plan has no schedule', buildInstalmentSchedule({ method: 'INSTALLMENTS', available: false, number_of_installments: 3 }, { nowMs: 0 }).length, 0);
eq('another method has no instalment schedule', buildInstalmentSchedule({ method: 'PAY_LATER' }, { nowMs: 0 }).length, 0);
const oddSchedule = buildInstalmentSchedule(
  { method: 'INSTALLMENTS', available: true, number_of_installments: 3, amount_per_installment: '3.33', due_days: 30 },
  { nowMs: 0, totalAmount: '10.00' }
);
eq('a 10.00 three-way split is exact', oddSchedule.map((row) => row.cents).join(','), '333,333,334');

/* ── Due statuses ──────────────────────────────────────────────────────── */

const NOW = Date.parse('2026-11-28T10:00:00Z');
eq('a past due date is overdue', dueStatus('2026-11-01T00:00:00Z', NOW), 'overdue');
eq('a future due date is upcoming', dueStatus('2026-12-01T00:00:00Z', NOW), 'upcoming');
eq('a paid row is paid regardless of the date', dueStatus('2026-11-01T00:00:00Z', NOW, true), 'paid');
eq('an unreadable date is not overdue', dueStatus(null, NOW), 'unknown');

/* ── Successful history ────────────────────────────────────────────────── */

check('APPROVED is successful', isSuccessfulStatus('APPROVED'));
check('CLOSED is successful', isSuccessfulStatus('CLOSED'));
check('COMPLETED alone is not in the documented list', !isSuccessfulStatus('COMPLETED'));
check('EXPIRED is unavailable in the enum', !EXPIRED_STATUS_AVAILABLE);
eq('four chips', HISTORY_FILTERS.length, 4);
eq('the default chip is successful', HISTORY_FILTERS[0], 'successful');
const rows = [
  { id: 1, status: 'APPROVED' },
  { id: 2, status: 'CLOSED' },
  { id: 3, status: 'CANCELLED_BY_CLIENT' },
  { id: 4, status: 'CANCELLED' },
  { id: 5, status: 'DISPUTED_BY_CLIENT' },
];
eq('successful rows', filterHistoryRows(rows, 'successful').length, 2);
eq('cancelled rows', filterHistoryRows(rows, 'cancelled').length, 2);
eq('expired is honestly empty', filterHistoryRows(rows, 'expired').length, 0);
eq('all keeps everything', filterHistoryRows(rows, 'all').length, 5);
eq('the summary counts successful rows', summarizeHistory(rows).count, 2);
eq('no total spent is invented', summarizeHistory(rows).spentCents, null);

/* ── Client public-profile states ──────────────────────────────────────── */

const client = {
  client_id: 4,
  first_name: 'Anna',
  last_initial: 'B',
  member_since: '2025-03-01T00:00:00Z',
  rating: 4.8,
  total_reviews: 12,
  total_jobs: 19,
  credibility_score: 88,
};
check('data → a card is shown', hasClientCard(client));
eq('the public name is first name + initial', clientDisplayName(client), 'Anna B.');
eq('the avatar fallback is the initial', clientInitial(client), 'A');
eq('stats only carry sent values', clientStats(client).length, 4);
eq('rating renders one decimal', ratingLabel(client), '4.8');
const newClient = { client_id: 9, first_name: 'Toomas', total_reviews: 0, rating: null, total_jobs: 0 };
check('a new client still has a card', hasClientCard(newClient));
eq('a new client has no rating, not 0.0', ratingLabel(newClient), null);
eq('no review stat is fabricated', clientStats(newClient).some((stat) => stat.key === 'rating'), false);
check('a 404/403 payload (null) hides the card', !hasClientCard(null));
eq('no client id means no route', clientProfileRoute(3, null), null);
eq('a real client id gives the route', clientProfileRoute(3, 4), '/job/3/client?clientId=4');

/* ── report ────────────────────────────────────────────────────────────── */

const total = passed + failures.length;
console.log(`round6Part3: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
}
