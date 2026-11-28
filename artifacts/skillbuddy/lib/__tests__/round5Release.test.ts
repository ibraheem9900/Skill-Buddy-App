/**
 * round5Release — the rules added for the Part 1 + Part 2 release round:
 * weekly earnings aggregation, primary/secondary skill writes, the floating
 * reminder sources, per-day dismissal and history pagination.
 *
 * Run with: node lib/__tests__/.out/lib/__tests__/round5Release.test.js
 */
import {
  buildEarningsSummary,
  canGoToNextWeek,
  centsOf,
  formatEarnings,
  shiftWeek,
  sumByType,
  totalEarningsCents,
  transactionsInWeek,
  weekRange,
  weekStartOf,
} from '../../lib/earnings';
import {
  EMPTY_SKILL_CHOICE,
  choosePrimary,
  chooseSecondary,
  isServiceChosen,
  planSkillWrites,
  primaryServiceIdOf,
  secondaryServiceIdOf,
  skillChoiceErrorKey,
  skillChoiceFrom,
  skillRoleLabel,
  skillsToDemote,
} from '../../lib/skillSelection';
import { buildReminderCandidates, isAssignedStatus, isPaymentPendingStatus, reminderRoute } from '../../lib/reminders';
import { addDismissed, dayKey, isDismissed, parseDismissed } from '../../lib/reminderDismiss';
import {
  HISTORY_PAGE_SIZE,
  advanceHistoryCursor,
  hasMoreHistory,
  initialHistoryCursors,
  mergeHistoryPage,
  pageAddedNothing,
  pendingHistoryCursors,
} from '../../lib/jobHistory';
import type { ProviderSkill } from '../../types';

declare const console: {
  log: (msg: string) => void;
  error: (msg: string, ...rest: unknown[]) => void;
};
declare const require: (id: string) => any;
declare const __dirname: string;

let passed = 0;
const failures: string[] = [];
function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}
function check(label: string, condition: boolean) {
  eq(label, condition, true);
}

/* ── Weekly earnings: only unambiguous sums ──────────────────────────────── */

const MON = Date.parse('2026-11-23T09:00:00Z'); // a Monday
eq('week starts on Monday', weekStartOf(Date.parse('2026-11-25T15:00:00Z')), weekStartOf(MON));
eq('week range is seven days', weekRange(MON).end - weekRange(MON).start, 7 * 86_400_000);
eq('previous week', shiftWeek(MON, -1) < MON, true);
eq('cannot go past the current week', canGoToNextWeek(weekStartOf(MON), MON), false);
eq('cents from a decimal string', centsOf('12.34'), 1234);
eq('unreadable amount is null', centsOf('not-a-number'), null);
eq('empty amount is null', centsOf(''), null);

const tx = [
  { transaction_type: 'ESCROW_RELEASE', amount: '30.00', created_at: '2026-11-24T10:00:00Z' },
  { transaction_type: 'ESCROW_RELEASE', amount: '19.50', created_at: '2026-11-26T10:00:00Z' },
  { transaction_type: 'CANCELLATION_COMPENSATION', amount: '5.00', created_at: '2026-11-25T10:00:00Z' },
  { transaction_type: 'ADJUSTMENT', amount: '-2.00', created_at: '2026-11-25T11:00:00Z' },
  // Outside the week.
  { transaction_type: 'ESCROW_RELEASE', amount: '99.00', created_at: '2026-11-17T10:00:00Z' },
];

eq('only the week is counted', transactionsInWeek(tx, weekStartOf(MON)).length, 4);
const sum = sumByType(transactionsInWeek(tx, weekStartOf(MON)), 'ESCROW_RELEASE', { requirePositive: true });
eq('escrow release sums in cents', sum.cents, 4950);
eq('escrow release row count', sum.rows, 2);

const summary = buildEarningsSummary(tx, weekStartOf(MON));
eq('total earnings from real rows', totalEarningsCents(summary), 4950);
eq('cancellation credits are their own figure', summary.figures.find((f) => f.key === 'cancellation_credits')?.cents, 500);
eq('penalties are unknown', summary.figures.find((f) => f.key === 'penalty_deductions')?.cents, null);
eq('refunds are unknown', summary.figures.find((f) => f.key === 'refunds')?.cents, null);
eq('commission is unknown', summary.figures.find((f) => f.key === 'platform_commission')?.cents, null);
eq('VAT is unknown', summary.figures.find((f) => f.key === 'vat')?.cents, null);
eq('unknown renders as a dash, never €0.00', formatEarnings(null), '—');
eq('known renders euro', formatEarnings(4950), '€49.50');

const unloaded = buildEarningsSummary(null, weekStartOf(MON));
eq('an unread wallet has no total', totalEarningsCents(unloaded), null);
const emptyWeek = buildEarningsSummary([], weekStartOf(MON));
eq('a loaded empty week is a real zero', totalEarningsCents(emptyWeek), 0);
eq('an empty week is flagged', emptyWeek.emptyWeek, true);
const negativeRelease = buildEarningsSummary(
  [{ transaction_type: 'ESCROW_RELEASE', amount: '-10.00', created_at: '2026-11-24T10:00:00Z' }],
  weekStartOf(MON)
);
eq('a negative escrow release is not guessed into a total', totalEarningsCents(negativeRelease), null);

/* ── Primary / secondary skills ──────────────────────────────────────────── */

let choice = choosePrimary(EMPTY_SKILL_CHOICE, 5);
eq('primary is set', choice.primaryServiceId, 5);
eq('primary required', skillChoiceErrorKey(EMPTY_SKILL_CHOICE), 'cp_skills_pick_primary');
choice = chooseSecondary(choice, 7);
eq('secondary is set', choice.secondaryServiceId, 7);
eq('pair is valid', skillChoiceErrorKey(choice), null);
eq('secondary cannot repeat the primary', chooseSecondary(choice, 5).secondaryServiceId, 7);
eq('re-picking the secondary as primary clears it', choosePrimary(choice, 7).secondaryServiceId, null);
eq('chosen services are flagged', isServiceChosen(choice, 5), true);
eq('role label for the primary', skillRoleLabel(choice, 5), 'PRIMARY');
eq('role label for the secondary', skillRoleLabel(choice, 7), 'SECONDARY');
eq('no label for an unrelated service', skillRoleLabel(choice, 9), null);

const existing = [
  { id: 11, service_id: 5, skill_type: 'PRIMARY', is_active: true, years_of_experience: 0 },
  { id: 12, service_id: 3, skill_type: 'PRIMARY', is_active: true, years_of_experience: 0 },
] as unknown as ProviderSkill[];

const writes = planSkillWrites({ primaryServiceId: 5, secondaryServiceId: 7 }, existing);
eq('two writes', writes.length, 2);
eq('existing skill is patched, not posted', writes[0].existingSkillId, 11);
eq('a new service is created first', writes[1].existingSkillId, null);
eq('primary type', writes[0].skillType, 'PRIMARY');
eq('secondary type', writes[1].skillType, 'SECONDARY');
const demoted = skillsToDemote({ primaryServiceId: 5, secondaryServiceId: 7 }, existing);
eq('the other PRIMARY row is demoted', demoted.length, 1);
eq('the demoted row is the old primary', demoted[0].skillId, 12);
eq('the chosen primary is never demoted', demoted.some((row) => row.skillId === 11), false);
eq('primary read back from the server', primaryServiceIdOf(existing), 5);
eq('no secondary reported', secondaryServiceIdOf(existing), null);
eq('prefill from the server rows', skillChoiceFrom(existing).primaryServiceId, 5);
eq('prefill never invents a secondary', skillChoiceFrom(existing).secondaryServiceId, null);
eq('no writes without a primary', planSkillWrites(EMPTY_SKILL_CHOICE, existing).length, 0);

/* ── Reminders: real sources only ────────────────────────────────────────── */

const NOW = Date.parse('2026-11-28T09:00:00Z');
const soon = new Date(NOW + 3 * 3_600_000).toISOString();
const later = new Date(NOW + 40 * 3_600_000).toISOString();
const past = new Date(NOW - 3 * 3_600_000).toISOString();

eq('assigned status', isAssignedStatus('PROVIDER_ASSIGNED'), true);
eq('in progress is assigned', isAssignedStatus('IN_PROGRESS'), true);
eq('open is not assigned', isAssignedStatus('OPEN'), false);
eq('payment pending status', isPaymentPendingStatus('PAYMENT_PENDING'), true);

const candidates = buildReminderCandidates({
  jobs: [
    { id: 1, status: 'PROVIDER_ASSIGNED', scheduled_at: soon },
    { id: 2, status: 'PROVIDER_ASSIGNED', scheduled_at: later },
    { id: 3, status: 'PROVIDER_ASSIGNED', scheduled_at: past },
    { id: 4, status: 'PAYMENT_PENDING', scheduled_at: later },
    { id: 5, status: 'OPEN', scheduled_at: soon },
    { id: 6, status: 'PROVIDER_ASSIGNED', scheduled_at: null },
  ],
  nowMs: NOW,
  documentsMissing: 2,
  documentsFromServer: true,
});
eq('one payment + one appointment + documents', candidates.length, 3);
eq('payment is a candidate', candidates.some((row) => row.kind === 'payment' && row.id === 'payment-4'), true);
eq('only the next-24h appointment', candidates.some((row) => row.kind === 'reminder' && row.id === 'job-1'), true);
eq('a job 40h away is not a reminder', candidates.some((row) => row.id === 'job-2'), false);
eq('a started job is not a reminder', candidates.some((row) => row.id === 'job-3'), false);
eq('an open job is not a reminder', candidates.some((row) => row.id === 'job-5'), false);
eq('documents need a real server answer', buildReminderCandidates({
  jobs: [],
  nowMs: NOW,
  documentsMissing: 3,
  documentsFromServer: false,
}).length, 0);
eq('no jobs read → nothing invented', buildReminderCandidates({
  jobs: null,
  nowMs: NOW,
  documentsMissing: 3,
  documentsFromServer: true,
}).filter((row) => row.kind !== 'documents').length, 0);
eq('payment opens the payment screen', reminderRoute({ kind: 'payment', id: 'payment-4', title: 'x' }), '/payment?jobId=4');
eq('appointment opens the job', reminderRoute({ kind: 'reminder', id: 'job-1', title: 'x' }), '/job/1');
eq('documents open the documents screen', reminderRoute({ kind: 'documents', id: 'documents', title: 'x' }), '/profile/documents');
eq('no route for nothing', reminderRoute(null), null);

/* ── Dismissal: per user, per day ────────────────────────────────────────── */

const today = dayKey(Date.parse('2026-11-28T10:00:00Z'));
eq('day key shape', /^\d{4}-\d{2}-\d{2}$/.test(today), true);
let dismissed = parseDismissed(null, today);
eq('nothing dismissed yet', dismissed.ids.length, 0);
dismissed = addDismissed(dismissed, 'payment-4', today);
eq('dismissed id stored', isDismissed(dismissed, 'payment-4', today), true);
eq('other ids stay visible', isDismissed(dismissed, 'job-1', today), false);
eq('duplicates collapse', addDismissed(dismissed, 'payment-4', today).ids.length, 1);
eq("yesterday's dismissal is dropped", parseDismissed(JSON.stringify({ day: '2026-11-27', ids: ['payment-4'] }), today).ids.length, 0);
eq('broken storage reads as empty', parseDismissed('{oops', today).ids.length, 0);

/* ── History pagination ──────────────────────────────────────────────────── */

const cursors = initialHistoryCursors();
eq('one cursor per finished status', cursors.length, 9);
eq('all start at offset 0', cursors.every((row) => row.offset === 0 && !row.done), true);
const advanced = advanceHistoryCursor(cursors[0], HISTORY_PAGE_SIZE);
eq('a full page advances the offset', advanced.offset, HISTORY_PAGE_SIZE);
eq('a full page is not the end', advanced.done, false);
eq('a short page ends the status', advanceHistoryCursor(cursors[0], 7).done, true);
eq('an empty page ends the status', advanceHistoryCursor(cursors[0], 0).done, true);
const mixed = [advanceHistoryCursor(cursors[0], 7), ...cursors.slice(1)];
eq('pending cursors exclude finished statuses', pendingHistoryCursors(mixed).length, 8);
eq('hasMore while any status is pending', hasMoreHistory(mixed), true);
eq('no more when all are done', hasMoreHistory(cursors.map((row) => ({ ...row, done: true }))), false);

const page1 = [
  { id: 1, status: 'CLOSED', created_at: '2026-11-01T10:00:00Z' },
  { id: 2, status: 'CANCELLED', created_at: '2026-11-20T10:00:00Z' },
];
const page2 = [
  { id: 2, status: 'CANCELLED', created_at: '2026-11-20T10:00:00Z' },
  { id: 3, status: 'COMPLETED', created_at: '2026-11-10T10:00:00Z' },
];
const mergedPage = mergeHistoryPage(page1, page2);
eq('appending a page keeps one row per id', mergedPage.length, 3);
eq('appended list stays newest first', mergedPage[0].id, 2);
eq('a page with nothing new is detected', pageAddedNothing(page1, [page1[0]]), true);
eq('a page with a new row is not empty', pageAddedNothing(page1, page2), false);

/* ── Source guards (no regression to the old behaviour) ──────────────────── */

const read = (relative: string) =>
  require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', '..', '..', relative), 'utf8');

const feedHook = read('hooks/useNearbyJobs.ts');
eq('the feed sends the approved skills', /service_ids/.test(feedHook), true);
eq('the feed has a no-skills state', /noskills/.test(feedHook), true);
eq('a non-pilot profile stops before the feed', /forbidden/.test(feedHook), true);
eq('the feed never falls back to an unfiltered request', /buildNearbyJobsQuery\(/.test(feedHook), true);

const createProvider = read('app/profile/create-provider.tsx');
eq('the pilot form is a stepper', /PILOT_APPLICATION_STEPS|stepIndex|nextStep/.test(createProvider), true);

const postScreen = read('app/job/post.tsx');
eq('the post wizard mounts the documents banner', /DocumentsGateBanner/.test(postScreen), true);

const bidScreen = read('app/job/[id]/bid.tsx');
eq('the bid screen mounts the documents banner', /DocumentsGateBanner/.test(bidScreen), true);

const tabsLayout = read('app/(tabs)/_layout.tsx');
eq('the tabs layout mounts the reminders overlay', /RemindersOverlay/.test(tabsLayout), true);

/* ── Report ──────────────────────────────────────────────────────────────── */

if (failures.length) {
  console.error(`✗ round5Release: ${failures.length} failure(s)`);
  for (const failure of failures) console.error('  -', failure);
  throw new Error(`round5Release: ${failures.length} failure(s)`);
}
console.log(`round5Release: ${passed}/${passed} assertions passed`);
