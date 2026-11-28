import {
  addMonths,
  amountDueNowCents,
  buildClientOrderSummary,
  buildInstalmentSchedule,
  buildProviderPayout,
  canPayWithCredits,
  centsToCreditPoints,
  creditPointsFor,
  creditPointsToCents,
  evaluatePlans,
  formatEur,
  formatIsoDate,
  splitIntoInstalments,
} from '../../features/payments/utils/priceCalculator';

/**
 * THE PAYMENT MATHS (Module 7 / Module 8).
 *
 * The numbers here are the specification's own examples:
 *   bid €30 → Before VAT €24.19, VAT €5.81, fee €0.99 (struck), total €30.00
 *   provider payout = 30 − 0.99 − 1.50 = €27.51  (the document prints 27.6 — the
 *   formula is implemented, and that discrepancy is reported to the product owner)
 */

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

/* ── Formatting ───────────────────────────────────────────────────────────── */

eq('euro formatting', formatEur(3000), '€30.00');
eq('euro formatting keeps cents', formatEur(1), '€0.01');
eq('a deduction uses a real minus sign', formatEur(-99), '−€0.99');
eq('zero', formatEur(0), '€0.00');
eq('iso date display', formatIsoDate('2026-12-19'), '19.12.2026');

/* ── The client summary (€30 bid) ─────────────────────────────────────────── */

const order = buildClientOrderSummary(3000);
eq('bid is the total', order.totalCents, 3000);
eq('before VAT', order.beforeVatCents, 2419);
eq('VAT', order.vatCents, 581);
eq('platform fee', order.platformFeeCents, 99);
eq('before VAT + VAT = bid', order.beforeVatCents + order.vatCents, 3000);
eq('credit points for €30', order.creditPointsEarned, 3);
eq('five summary lines', order.lines.length, 5);
eq('the fee line is struck through', order.lines[3].struck, true);
eq('the total line is the bid', order.lines[4].amountCents, 3000);
eq('a €150 bid before VAT', buildClientOrderSummary(15000).beforeVatCents, 12097);
eq('a €150 bid VAT', buildClientOrderSummary(15000).vatCents, 2903);

/* ── The provider payout (formula, not the document's 27.6) ───────────────── */

const payout = buildProviderPayout(3000);
eq('commission is 5% of the bid', payout.commissionCents, 150);
eq('platform fee', payout.platformFeeCents, 99);
eq('payout is bid − fee − commission', payout.payoutCents, 2751);
eq('payout is NOT hardcoded to 27.6', payout.payoutCents === 2760, false);
eq('payout arithmetic', payout.bidCents - payout.platformFeeCents - payout.commissionCents, payout.payoutCents);
eq('provider sees the same VAT split', payout.vatCents, 581);
eq('payout lines', payout.lines.length, 6);

/* ── Instalments: three payments, remainder on the last ───────────────────── */

const even = splitIntoInstalments(3000);
eq('three parts', even.length, 3);
eq('first part', even[0], 1000);
eq('second part', even[1], 1000);
eq('third part', even[2], 1000);

const odd = splitIntoInstalments(10001);
eq('parts always add up', odd[0] + odd[1] + odd[2], 10001);
eq('the equal shares round down', odd[0], 3333);
eq('the remainder sits on the last part', odd[2], 3335);

const schedule = buildInstalmentSchedule(3000, Date.UTC(2026, 10, 22, 12));
eq('three scheduled rows', schedule.length, 3);
eq('first row is today', schedule[0].dueDateIso, '2026-11-22');
eq('second row is one month later', schedule[1].dueDateIso, '2026-12-22');
eq('third row is two months later', schedule[2].dueDateIso, '2027-01-22');
eq('first instalment amount', schedule[0].amountCents, 1000);

/* Month-end clamping (31 Jan + 1 month is the last day of February). */
const clamped = addMonths(new Date(2026, 0, 31, 12).getTime(), 1);
eq('month-end clamp', new Date(clamped).getDate(), 28);

/* ── What is due NOW per plan ─────────────────────────────────────────────── */

eq('pay now charges the bid', amountDueNowCents('pay_now', 3000), 3000);
eq('pay later charges nothing now', amountDueNowCents('pay_later', 3000), 0);
eq('instalments charge the first part', amountDueNowCents('instalments', 3000), 1000);

/* ── Plan eligibility (the exact threshold rules) ─────────────────────────── */

const newClient = evaluatePlans({ completedTasks: 3, billCents: 3000 });
eq('pay now is always available', newClient.payNow.available, true);
eq('pay now has no lock message', newClient.payNow.reasonKey, null);
eq('pay later locked for 3 tasks', newClient.payLater.available, false);
eq('pay later carries the exact message key', newClient.payLater.reasonKey, 'pay_plan_na_pay_later');
eq('instalments locked for 3 tasks', newClient.instalments.available, false);
eq(
  'instalments carries the exact message key',
  newClient.instalments.reasonKey,
  'pay_plan_na_instalments'
);

const twenty = evaluatePlans({ completedTasks: 20, billCents: 3000 });
eq('pay later unlocks at 20 tasks', twenty.payLater.available, true);
eq('pay later has no message at 20 tasks', twenty.payLater.reasonKey, null);
eq('instalments still locked at a €30 bill', twenty.instalments.available, false);

const big = evaluatePlans({ completedTasks: 25, billCents: 15000 });
eq('all three available at 25 tasks / €150', big.payNow.available && big.payLater.available && big.instalments.available, true);

const exactlyHundred = evaluatePlans({ completedTasks: 20, billCents: 10000 });
eq('a bill of exactly €100 does NOT unlock instalments', exactlyHundred.instalments.available, false);
eq('one cent over €100 does', evaluatePlans({ completedTasks: 20, billCents: 10001 }).instalments.available, true);

/* ── Credit points ────────────────────────────────────────────────────────── */

eq('points for €30', creditPointsFor(3000), 3);
eq('points for €24.19', creditPointsFor(2419), 2.4);
eq('500 points are €50', creditPointsToCents(500), 5000);
eq('€30 costs 300 points', centsToCreditPoints(3000), 300);
eq('50 points do not cover €30', canPayWithCredits(50, 3000), false);
eq('500 points cover €30', canPayWithCredits(500, 3000), true);

/* ── Report ───────────────────────────────────────────────────────────────── */

if (failures.length > 0) {
  console.log(`✗ paymentPricing: ${failures.length} failure(s)`);
  failures.forEach((failure) => console.log(`  - ${failure}`));
}
console.log(`paymentPricing: ${passed}/${passed + failures.length} assertions passed`);
