/**
 * round7Part4 — the Part 4 rules:
 *   • EUR ↔ credit points (1 point = €0.10, HALF-UP to whole points)
 *   • urgent 12-hour slot window (boundary, midnight crossing, Anytime, empty)
 *   • bid ranking / recommended top 3 / filters / new-bids pill
 *   • restart-timer limit and outcome mapping
 *   • who may start a chat or call, conversation reuse, inbox order
 *   • change-request state machine and validation (time and price separate)
 *   • job version diff (added / removed / changed days, slots, price, hours)
 *   • provider cancel reason validation
 *   • saved-card gate
 *   • capability flags (defaults, runtime 404 disable, reset)
 *
 * Run: node lib/__tests__/.out/lib/__tests__/round7Part4.test.js
 */
import {
  amountToCents,
  amountToPoints,
  centsToPoints,
  formatEuro,
  formatPoints,
  pointsToCents,
  priceParts,
  rangeParts,
  sumAmounts,
} from '../../lib/pricePoints';
import { CENTS_PER_POINT } from '../../constants/pricing';
import { URGENT_WINDOW_HOURS } from '../../constants/urgent';
import {
  anytimeAvailableToday,
  hasUrgentSlot,
  tallinnWallInstant,
  urgentAvailability,
  urgentSlotEligibility,
} from '../../lib/urgentWindow';
import { tallinnMidnightUtc } from '../../lib/tallinnWeek';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  filterBids,
  formatDurationMinutes,
  incomingBidCount,
  rankBids,
  recommendedTop,
} from '../../lib/bidRanking';
import { RESTART_LIMIT, restartOutcomeFromStatus, restartState } from '../../lib/restartTimer';
import {
  canCall,
  canCloseChat,
  canReply,
  canStartChat,
  conversationKey,
  findExistingConversation,
  sortConversations,
} from '../../lib/chatRules';
import {
  acceptedValuesFor,
  buildChangeRequests,
  canTransition,
  needsExtraPayment,
  transitionChangeRequest,
  validateHoursIncrease,
  validatePriceIncrease,
} from '../../lib/changeRequests';
import { daysForView, diffJobVersions, hasChanges } from '../../lib/jobDiff';
import {
  CANCEL_REASON_PRESETS,
  CUSTOM_REASON_MAX,
  canSubmitCancel,
  consequenceFromResponse,
  providerCancelPayload,
  validateCancelReason,
} from '../../lib/providerCancelReason';
import { evaluateJobSubmitGate } from '../../lib/savedCardGate';
import {
  DEFAULT_CAPABILITIES,
  capabilityFromStatus,
  capabilitySnapshot,
  disableCapability,
  isCapabilityEnabled,
  resetCapabilities,
} from '../../lib/capabilities';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean): void {
  if (condition) passed += 1;
  else failures.push(name);
}

function eq<T>(name: string, actual: T, expected: T): void {
  const same = JSON.stringify(actual) === JSON.stringify(expected);
  if (!same) failures.push(`${name} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
  else passed += 1;
}

/* ── Money and points ───────────────────────────────────────────────────── */

eq('1 point is 10 cents', CENTS_PER_POINT, 10);
eq('"30.00" is 3000 cents', amountToCents('30.00'), 3000);
eq('comma decimals parse', amountToCents('30,50'), 3050);
eq('thousands separators parse', amountToCents('1.234,56'), 123456);
eq('a euro sign is ignored', amountToCents('€12.00'), 1200);
eq('negative amounts parse', amountToCents('-5.00'), -500);
eq('junk is null, never 0', amountToCents('abc'), null);
eq('€30.00 is 300 points', centsToPoints(3000), 300);
eq('€0.99 rounds UP to 10 pts', centsToPoints(99), 10);
eq('€0.94 rounds to 9 pts', centsToPoints(94), 9);
eq('€0.95 rounds up to 10 pts', centsToPoints(95), 10);
eq('zero is zero', centsToPoints(0), 0);
eq('a deduction keeps its sign', centsToPoints(-500), -50);
eq('a large price stays exact', centsToPoints(12345678), 1234568);
eq('points convert back exactly', pointsToCents(300), 3000);
eq('amountToPoints uses the same rule', amountToPoints('30.00'), 300);
check('EUR formatting keeps two decimals', formatEuro(3000, 'en-GB').includes('30.00'));
check('German EUR uses a comma', formatEuro(3050, 'de-DE').includes('30,50'));
eq('points formatting', formatPoints(300, 'en-GB'), '300 pts');
check('German points group', formatPoints(1200, 'de-DE').includes('1.200'));
const parts = priceParts('30.00', 'en-GB');
eq('priceParts exposes cents', parts?.cents, 3000);
eq('priceParts exposes points', parts?.points, 300);
eq('unreadable price has no parts', priceParts('nope'), null);
const range = rangeParts('30.00', '60.00', 'en-GB', { perHour: true });
eq('a range keeps both bounds in EUR', range?.euro, '€30.00/h – €60.00/h');
eq('a range keeps both bounds in points', range?.points, '300 – 600 pts/h');
const equalRange = rangeParts('30.00', '30.00', 'en-GB');
eq('equal bounds collapse to one price', equalRange?.euro, '€30.00');
eq('sums are integer cents', sumAmounts(['12.50', '7.50', null, '0.99']), 2099);

/* ── Urgent window ─────────────────────────────────────────────────────── */

eq('the urgent window is 12 hours', URGENT_WINDOW_HOURS, 12);
const midnight = tallinnMidnightUtc(2026, 11, 28); // +02:00 in November
const slots = [
  { key: 'MORNING', startMinutes: 8 * 60, endMinutes: 11 * 60 },
  { key: 'MIDDAY', startMinutes: 11 * 60, endMinutes: 14 * 60 },
  { key: 'AFTERNOON', startMinutes: 14 * 60, endMinutes: 17 * 60 },
  { key: 'EVENING', startMinutes: 17 * 60, endMinutes: 20 * 60 },
  { key: 'NIGHT', startMinutes: 20 * 60, endMinutes: 23 * 60 },
  { key: 'ANYTIME', startMinutes: 8 * 60, endMinutes: 23 * 60 },
];
// now = 07:00 Tallinn → 08:00 starts in 1 h; 20:00 starts in 13 h (outside).
const now7 = tallinnWallInstant(midnight, 7 * 60);
eq('a slot one hour away is urgent-eligible', urgentSlotEligibility(slots[0], midnight, now7), 'available');
eq('a slot 13 h away is outside the window', urgentSlotEligibility(slots[4], midnight, now7), 'outside_window');
// now = 08:00 exactly → an 08:00 start is still inside [now, now + 12 h].
const now8 = tallinnWallInstant(midnight, 8 * 60);
eq('a start equal to now is still bookable', urgentSlotEligibility(slots[0], midnight, now8), 'available');
const now801before = tallinnWallInstant(midnight, 8 * 60 + 1);
eq('a slot that started a minute ago is disabled', urgentSlotEligibility(slots[0], midnight, now801before), 'already_started');
// Boundary: now = 08:00, the 20:00 slot starts exactly 12 h later → inclusive.
eq('the 12-hour end boundary is inclusive', urgentSlotEligibility(slots[4], midnight, now8), 'available');
// One minute earlier (07:59) the 20:00 start is 12 h 01 min away → outside.
const now759 = tallinnWallInstant(midnight, 7 * 60 + 59);
eq('a start past the boundary is outside', urgentSlotEligibility(slots[4], midnight, now759), 'outside_window');
// Midnight crossing: 23:30 today → tomorrow 08:00 is 8.5 h away.
const now2330 = tallinnWallInstant(midnight, 23 * 60 + 30);
const tomorrow = tallinnMidnightUtc(2026, 11, 29);
eq('tomorrow morning is reachable after midnight', urgentSlotEligibility(slots[0], tomorrow, now2330), 'available');
eq('tomorrow evening is not', urgentSlotEligibility(slots[4], tomorrow, now2330), 'outside_window');
check('no urgent slot remains at 23:30 today', !hasUrgentSlot(slots, midnight, now2330));
check('Anytime is closed after 23:00', !anytimeAvailableToday(now2330));
check('Anytime is offered at 22:59', anytimeAvailableToday(tallinnWallInstant(midnight, 22 * 60 + 59)));
const availability = urgentAvailability({
  todaySlots: slots,
  tomorrowSlots: slots,
  todayStartMs: midnight,
  tomorrowStartMs: tomorrow,
  nowMs: now2330,
});
check('tomorrow is enabled at night', availability.tomorrowEnabled);
check('today is disabled at 23:30', !availability.todayEnabled);
check('something is always available here', !availability.noneAtAll);
const empty = urgentAvailability({
  todaySlots: [],
  tomorrowSlots: [],
  todayStartMs: midnight,
  tomorrowStartMs: tomorrow,
  nowMs: now8,
});
check('no slots at all reports noneAtAll', empty.noneAtAll);

/* ── Bid ranking, top 3, filters ───────────────────────────────────────── */

const bid = (id: string, score: number, created: string, patch: Record<string, unknown> = {}) => ({
  id,
  total_score: score,
  created_at: created,
  offered_price: '30.00',
  distance_km: 2,
  provider: { id: `p${id}`, star_rating: 4.5, badge_count: 1, badge_tier: 'SILVER' },
  ...patch,
});
const bids = [
  bid('a', 70, '2026-11-28T10:00:00Z'),
  bid('b', 90, '2026-11-28T12:00:00Z', { is_recommended: true }),
  bid('c', 80, '2026-11-28T09:00:00Z'),
  bid('d', 80, '2026-11-28T08:00:00Z'),
  bid('e', 60, '2026-11-28T07:00:00Z', { is_favourite: true }),
];
const ranked = rankBids(bids);
eq('highest total_score first', ranked.map((row) => row.id), ['b', 'd', 'c', 'a', 'e']);
eq('ties go to the earlier bid', ranked[1].id, 'd');
const top = recommendedTop(bids);
eq('top 3 fills from the next best', top.map((row) => row.id), ['b', 'd', 'c']);
eq('recommended is capped at three', top.length, 3);
eq('the backend-recommended bid leads', top[0].id, 'b');
const filtered = filterBids(bids, { ...EMPTY_FILTERS, minPriceCents: 4000, maxPriceCents: 5000 });
eq('price filters exclude every 30.00 bid', filtered.length, 0);
const favourited = filterBids(bids, { ...EMPTY_FILTERS, favouritesOnly: true });
eq('favourites only', favourited.map((row) => row.id), ['e']);
const byRating = filterBids(bids, { ...EMPTY_FILTERS, rating: '4.5' });
eq('the 4.5 floor keeps the 4.5 bids', byRating.length, 5);
const byDistance = filterBids(bids, { ...EMPTY_FILTERS, distance: '1' });
eq('a 1 km limit excludes 2 km bids', byDistance.length, 0);
const byBadge = filterBids(bids, { ...EMPTY_FILTERS, badge: 'GOLD' });
eq('a GOLD floor excludes SILVER', byBadge.length, 0);
const hasBadges = filterBids(bids, { ...EMPTY_FILTERS, badge: 'HAS_ANY' });
eq('has-badges keeps badged bids', hasBadges.length, 5);
eq('active filters count groups', activeFilterCount({ ...EMPTY_FILTERS, rating: '4.0', distance: '3' }), 2);
eq('no filters is zero', activeFilterCount(EMPTY_FILTERS), 0);
eq('new bids count compares ids', incomingBidCount(['a', 'b'], bids), 3);
eq('no new bids means zero', incomingBidCount(bids.map((row) => row.id), bids), 0);
eq('duration formats hours and minutes', formatDurationMinutes(150, { h: 'h', min: 'min' }), '2 h 30 min');
eq('duration formats minutes only', formatDurationMinutes(45, { h: 'h', min: 'min' }), '45 min');
eq('a missing duration is null, not 0', formatDurationMinutes(null, { h: 'h', min: 'min' }), null);

/* ── Restart timer ─────────────────────────────────────────────────────── */

eq('the restart allowance is 3', RESTART_LIMIT, 3);
const fresh = restartState({ timer_restart_count: 0, can_restart_timer: true, status: 'OPEN' });
check('a fresh job may restart', fresh.canRestart);
eq('remaining is the limit', fresh.remaining, 3);
const usedUp = restartState({ timer_restart_count: 3, can_restart_timer: true, status: 'OPEN' });
check('three restarts disable the action', !usedUp.canRestart);
eq('the reason is the limit', usedUp.reason, 'limit');
eq('the counter shows 3 of 3', usedUp.used, 3);
const backendSaysNo = restartState({ timer_restart_count: 1, can_restart_timer: false, status: 'OPEN' });
check('the backend flag wins', !backendSaysNo.canRestart);
const closed = restartState({ timer_restart_count: 0, can_restart_timer: true, status: 'CANCELLED' });
check('a cancelled job cannot restart', !closed.canRestart);
eq('an accepted restart is ok', restartOutcomeFromStatus(200), 'ok');
eq('409 is the limit', restartOutcomeFromStatus(409), 'limit');
eq('404 turns the capability off', restartOutcomeFromStatus(404), 'not_found');
eq('500 is a transient error', restartOutcomeFromStatus(500), 'error');

/* ── Chat and call rules ───────────────────────────────────────────────── */

eq('a bidding job is a bidding stage', canStartChat('CLIENT', { status: 'OPEN' }), true);
eq('a provider cannot start before assignment', canStartChat('PROVIDER', { status: 'OPEN' }), false);
check('a provider cannot call before assignment', !canCall('PROVIDER', { status: 'OPEN' }));
check('the client can call before assignment', canCall('CLIENT', { status: 'OPEN' }));
eq('after assignment either side can start', canStartChat('PROVIDER', { status: 'PROVIDER_ASSIGNED', assigned_provider_id: 'p1' }), true);
eq('a provider may reply to a client-started chat', canReply('PROVIDER', { status: 'OPEN' }, { participant: true }), true);
eq('a closed chat is read-only', canReply('CLIENT', { status: 'OPEN' }, { chatClosed: true }), false);
eq('a cancelled job blocks chat', canStartChat('CLIENT', { status: 'CANCELLED' }), false);
eq('only the client may close', canCloseChat('CLIENT', { status: 'OPEN' }), true);
eq('a provider may not close', canCloseChat('PROVIDER', { status: 'OPEN' }), false);
eq('the conversation key is job + provider', conversationKey('12', 'p4'), '12::p4');
const conversations = [
  { id: 'c1', job_id: '12', provider_id: 'p4', last_message_at: '2026-11-28T09:00:00Z' },
  { id: 'c2', job_id: '12', provider_id: 'p5', last_message_at: '2026-11-28T11:00:00Z' },
];
eq('an existing conversation is reused', findExistingConversation(conversations, '12', 'p4')?.id, 'c1');
eq('a new bidder has no conversation yet', findExistingConversation(conversations, '12', 'p9'), null);
eq('the inbox is newest first', sortConversations(conversations).map((row) => row.id), ['c2', 'c1']);

/* ── Change requests ───────────────────────────────────────────────────── */

eq('a higher price passes', validatePriceIncrease('30.00', '35.00').valid, true);
eq('the same price is refused', validatePriceIncrease('30.00', '30.00').code, 'NOT_GREATER');
eq('a lower price is refused', validatePriceIncrease('30.00', '25.00').code, 'NOT_GREATER');
eq('three decimals are refused', validatePriceIncrease('30.00', '35.001').code, 'TOO_MANY_DECIMALS');
eq('an absurd price is capped', validatePriceIncrease('30.00', '9000.00').code, 'OVER_MAX');
eq('more hours pass', validateHoursIncrease(3, 5, 8).valid, true);
eq('the same hours are refused', validateHoursIncrease(3, 3, 8).code, 'HOURS_NOT_GREATER');
eq('hours past 23:00 are refused', validateHoursIncrease(3, 9, 8).code, 'EXCEEDS_DAY_END');
eq('fractional hours are refused', validateHoursIncrease(3, 4.5, 8).code, 'NOT_WHOLE_HOURS');
const requests = buildChangeRequests({ jobId: '12', currentHours: 3, currentPrice: '30.00', nextHours: 5, nextPrice: '40.00' });
eq('two independent requests are built', requests.length, 2);
eq('one is a TIME request', requests[0].kind, 'TIME');
eq('one is a PRICE request', requests[1].kind, 'PRICE');
check('both start pending', requests.every((row) => row.status === 'PENDING'));
const unchanged = buildChangeRequests({ jobId: '12', currentHours: 3, currentPrice: '30.00', nextHours: 3, nextPrice: '30.00' });
eq('no-op changes build nothing', unchanged.length, 0);
const request = { ...requests[0], id: 'r1' };
eq('pending can be accepted', canTransition('PENDING', 'ACCEPTED'), true);
eq('accepted is terminal', canTransition('ACCEPTED', 'DECLINED'), false);
const accepted = transitionChangeRequest(request as never, 'ACCEPTED', '2026-11-28T10:00:00Z');
eq('accepting moves the status', accepted.status, 'ACCEPTED');
eq('a terminal row does not move again', transitionChangeRequest(accepted as never, 'DECLINED').status, 'ACCEPTED');
const values = acceptedValuesFor([accepted as never]);
eq('an accepted TIME row updates the hours', values.hours, 5);
eq('an accepted TIME row leaves the price alone', values.price, null);
const acceptedPrice = transitionChangeRequest({ ...requests[1], id: 'r2' } as never, 'ACCEPTED');
check('an accepted price increase needs a payment', needsExtraPayment([acceptedPrice as never]));
check('a pending price increase needs no payment yet', !needsExtraPayment([requests[1] as never]));

/* ── Job version diff ──────────────────────────────────────────────────── */

const original = {
  version: 1,
  description: 'Clean the flat',
  expected_hours: 3,
  final_price: '30.00',
  days: [
    { date: '2026-12-01', slots: ['MORNING'], expected_hours: 2, note: null },
    { date: '2026-12-02', slots: ['EVENING'], expected_hours: 1, note: 'bring ladder' },
  ],
};
const edited = {
  version: 2,
  description: 'Clean the flat and the balcony',
  expected_hours: 4,
  final_price: '40.00',
  days: [
    { date: '2026-12-01', slots: ['MORNING', 'MIDDAY'], expected_hours: 3, note: null },
    { date: '2026-12-03', slots: ['EVENING'], expected_hours: 1, note: null },
  ],
};
const diff = diffJobVersions(original, edited);
eq('the description is marked changed', diff.description.state, 'CHANGED');
eq('the price is marked changed', diff.price.state, 'CHANGED');
eq('total hours are marked changed', diff.expectedHours.state, 'CHANGED');
eq('the edited day keeps its date', diff.days[0].date, '2026-12-01');
eq('its slot set changed', diff.days[0].slots.state, 'CHANGED');
eq('the removed day is marked removed', diff.days[1].state, 'REMOVED');
eq('the added day is marked added', diff.days[2].state, 'ADDED');
check('a diff reports changes', hasChanges(diff));
eq('changes-only keeps the three changed days', daysForView(diff, true).length, 3);
const same = diffJobVersions(original, original);
check('an identical version has no changes', !hasChanges(same));
eq('changes-only on an identical version is empty', daysForView(same, true).length, 0);
const reordered = diffJobVersions(original, {
  ...original,
  days: [{ date: '2026-12-01', slots: ['MORNING'], expected_hours: 2, note: null }, { date: '2026-12-02', slots: ['EVENING'], expected_hours: 1, note: 'bring ladder' }],
});
check('an unchanged copy has no changes', !hasChanges(reordered));

/* ── Provider cancel reason ────────────────────────────────────────────── */

eq('seven presets exist', CANCEL_REASON_PRESETS.length, 7);
check('every preset has an i18n key', CANCEL_REASON_PRESETS.every((preset) => preset.labelKey.startsWith('cancel.reason.')));
eq('a preset is valid', validateCancelReason({ presetId: 'unwell' }).valid, true);
eq('a preset sends its English label', validateCancelReason({ presetId: 'unwell' }).reason, 'I am unwell');
eq('no preset is invalid', validateCancelReason({ presetId: null }).code, 'NO_PRESET');
eq('an unknown preset is invalid', validateCancelReason({ presetId: 'nope' }).code, 'UNKNOWN_PRESET');
eq('Other without text is invalid', validateCancelReason({ presetId: 'other', customText: '  ' }).code, 'CUSTOM_REQUIRED');
eq('Other with two characters is too short', validateCancelReason({ presetId: 'other', customText: 'ab' }).code, 'CUSTOM_TOO_SHORT');
eq('Other with three characters passes', validateCancelReason({ presetId: 'other', customText: 'abc' }).valid, true);
eq('Other sends the typed text', validateCancelReason({ presetId: 'other', customText: ' abc ' }).reason, 'abc');
const longText = 'x'.repeat(CUSTOM_REASON_MAX + 1);
eq('Other over the limit is refused', validateCancelReason({ presetId: 'other', customText: longText }).code, 'CUSTOM_TOO_LONG');
check('the submit button follows validity', canSubmitCancel({ presetId: 'safety', customText: '' }));
check('an empty form cannot submit', !canSubmitCancel({ presetId: null }));
eq('the payload carries the reason', providerCancelPayload({ presetId: 'schedule' }), { reason: 'Schedule conflict' });
eq('no payload without a reason', providerCancelPayload({ presetId: null }), null);
eq('a backend penalty is shown verbatim', consequenceFromResponse({ penalty_message: '€5 fee applied' }), '€5 fee applied');
eq('no penalty text is invented', consequenceFromResponse({ message: 'ok' }), null);

/* ── Saved card gate ───────────────────────────────────────────────────── */

eq('no card blocks the submit', evaluateJobSubmitGate(false).blocked, true);
eq('the block explains itself', evaluateJobSubmitGate(false).code, 'NO_SAVED_CARD');
eq('a card passes', evaluateJobSubmitGate(true).blocked, false);

/* ── Capability flags ──────────────────────────────────────────────────── */

resetCapabilities();
check('chat is OFF (no endpoint)', !isCapabilityEnabled('chat'));
check('call is OFF (no endpoint)', !isCapabilityEnabled('call'));
check('change requests are OFF', !isCapabilityEnabled('changeRequests'));
check('job versions are OFF', !isCapabilityEnabled('jobVersions'));
check('restart timer is ON', isCapabilityEnabled('restartTimer'));
check('provider cancel is ON', isCapabilityEnabled('providerCancel'));
check('saved-card status is OFF', !isCapabilityEnabled('savedCardStatus'));
eq('every default flag exists', Object.keys(DEFAULT_CAPABILITIES).length, 10);
disableCapability('restartTimer');
check('a runtime 404 disables the flag', !isCapabilityEnabled('restartTimer'));
resetCapabilities();
check('the reset restores it', isCapabilityEnabled('restartTimer'));
eq('a 405 disables and reports off', capabilityFromStatus('providerCancel', 405), false);
check('the session now reports it off', !isCapabilityEnabled('providerCancel'));
resetCapabilities();
eq('a transient 500 keeps it on', capabilityFromStatus('providerCancel', 500), true);
eq('the snapshot reflects every flag', Object.keys(capabilitySnapshot()).length, 10);

/* ── report ────────────────────────────────────────────────────────────── */

const total = passed + failures.length;
console.log(`round7Part4: ${passed}/${total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  (process as unknown as { exitCode: number }).exitCode = 1;
}
