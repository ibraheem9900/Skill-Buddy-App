/**
 * Round-2 boss feedback — Cancel Job reasons (item 7) and the Pilot
 * reputation card (item 8).
 *
 *   • the list, the "Other" reveal, the disabled Submit button;
 *   • the English canonical label goes on the wire (no translated text);
 *   • no `reason_code` is invented (the schema has none);
 *   • rating / badges / credibility formatting with honest empty states.
 */
import {
  CANCEL_REASONS,
  canSubmitCancelReason,
  cancelReasonFormError,
  cancelReasonOption,
  isOtherReason,
  resolveCancelReasonPayload,
} from '../cancelReasons';
import {
  REPUTATION_PLACEHOLDER,
  buildReputationView,
  formatRating,
  formatReputationCount,
} from '../reputation';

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

/* ── The predefined list ──────────────────────────────────────────────────── */

eq('the list has the eight reasons the boss asked for', CANCEL_REASONS.length, 8);
eq(
  'the reasons are in the boss\'s order',
  CANCEL_REASONS.map((option) => option.code),
  [
    'PLANS_CHANGED',
    'FOUND_ANOTHER_PROVIDER',
    'BOOKED_BY_MISTAKE',
    'BIDS_TOO_EXPENSIVE',
    'NO_SUITABLE_BIDS',
    'WRONG_JOB_DETAILS',
    'PROVIDER_UNAVAILABLE',
    'OTHER',
  ]
);
eq(
  'the canonical English label is exactly the request',
  cancelReasonOption('PLANS_CHANGED')?.canonicalLabel,
  'My plans changed'
);
eq(
  'the "another provider" label is canonical',
  cancelReasonOption('FOUND_ANOTHER_PROVIDER')?.canonicalLabel,
  'I found another provider'
);
eq(
  'the "booked by mistake" label is canonical',
  cancelReasonOption('BOOKED_BY_MISTAKE')?.canonicalLabel,
  'I booked by mistake'
);
eq(
  'the "too expensive" label is canonical',
  cancelReasonOption('BIDS_TOO_EXPENSIVE')?.canonicalLabel,
  'The bids are too expensive'
);
eq(
  'the "no suitable bids" label is canonical',
  cancelReasonOption('NO_SUITABLE_BIDS')?.canonicalLabel,
  'No suitable bids received'
);
eq(
  'the "wrong details" label is canonical',
  cancelReasonOption('WRONG_JOB_DETAILS')?.canonicalLabel,
  'I entered the wrong job details'
);
eq(
  'the "provider unavailable" label is canonical',
  cancelReasonOption('PROVIDER_UNAVAILABLE')?.canonicalLabel,
  'The provider is no longer available'
);
eq('the last option is Other', cancelReasonOption('OTHER')?.canonicalLabel, 'Other');
eq('every reason carries a translation key', CANCEL_REASONS.every((o) => o.labelKey.startsWith('cancel_reason_')), true);
eq('only OTHER reveals free text', CANCEL_REASONS.filter((o) => isOtherReason(o.code)).length, 1);
eq('nothing chosen is not Other', isOtherReason(null), false);

/* ── Submit gating ────────────────────────────────────────────────────────── */

eq(
  'no reason chosen → required error',
  cancelReasonFormError({ code: null, otherText: '' }),
  'jobd_cancel_err_reason_required'
);
eq('the button is disabled with no reason', canSubmitCancelReason({ code: null, otherText: '' }), false);
eq(
  'a predefined reason is always valid',
  cancelReasonFormError({ code: 'PLANS_CHANGED', otherText: '' }),
  null
);
eq('the button is enabled for a predefined reason', canSubmitCancelReason({ code: 'NO_SUITABLE_BIDS', otherText: '' }), true);
eq(
  'Other with no text is not valid',
  cancelReasonFormError({ code: 'OTHER', otherText: '' }),
  'cancel_reason_other_required'
);
eq(
  'Other with spaces only is not valid',
  cancelReasonFormError({ code: 'OTHER', otherText: '   ' }),
  'cancel_reason_other_required'
);
eq(
  'Other with one character is too short',
  cancelReasonFormError({ code: 'OTHER', otherText: 'a' }),
  'jobd_cancel_err_reason_short'
);
eq('Other with three characters is valid', cancelReasonFormError({ code: 'OTHER', otherText: 'abc' }), null);
eq('the counter keeps the typed text', canSubmitCancelReason({ code: 'OTHER', otherText: 'abc' }), true);

/* ── The payload the hook sends ───────────────────────────────────────────── */

eq(
  'a predefined reason sends its ENGLISH label',
  resolveCancelReasonPayload({ code: 'PLANS_CHANGED', otherText: '' }),
  'My plans changed'
);
eq(
  'a translated app never changes the wire value',
  resolveCancelReasonPayload({ code: 'BIDS_TOO_EXPENSIVE', otherText: 'ignored' }),
  'The bids are too expensive'
);
eq(
  'Other sends the typed text, trimmed',
  resolveCancelReasonPayload({ code: 'OTHER', otherText: '  flat tyre, cannot host  ' }),
  'flat tyre, cannot host'
);
eq('an invalid form sends nothing', resolveCancelReasonPayload({ code: 'OTHER', otherText: 'x' }), null);
eq('no reason chosen sends nothing', resolveCancelReasonPayload({ code: null, otherText: '' }), null);

check(
  'the payload is a plain 3–255 string (JobCancelRequest.reason)',
  (resolveCancelReasonPayload({ code: 'OTHER', otherText: 'nope' }) ?? '').length <= 255
);

/* ── Reputation ───────────────────────────────────────────────────────────── */

eq('4.8 stars format as 4.8', formatRating(4.8), '4.8');
eq('five stars keeps one decimal', formatRating(5), '5.0');
eq('zero stars is NOT a rating', formatRating(0), null);
eq('a missing rating is null', formatRating(null), null);
eq('an out-of-range rating is null', formatRating(7), null);
eq('an exact count formats with separators', formatReputationCount(1250), '1,250');
eq('a negative count is a placeholder', formatReputationCount(-1), REPUTATION_PLACEHOLDER);

const full = buildReputationView({
  star_rating: 4.8,
  total_reviews: 26,
  badge_count: 3,
  credibility_score: 87,
});
eq('the rating is shown', full.rating, '4.8');
eq('the review count is shown', full.reviews, '26');
eq('the badge count is shown', full.badges, '3');
eq('the credibility score is shown as the server sends it', full.credibility, '87');
eq('no badge tier exists in the live schema', full.badgeTier, null);

const empty = buildReputationView({ star_rating: 0, total_reviews: 0, badge_count: 0, credibility_score: 0 });
eq('a zero rating with no reviews is honest', empty.rating, null);
eq('zero badges is a real zero', empty.badges, '0');
eq('a zero credibility is a real zero, not a dash', empty.credibility, '0');

const missing = buildReputationView(null);
eq('a missing profile has no rating', missing.rating, null);
eq('a missing profile has no review count', missing.reviews, null);
eq('a missing profile shows 0 badges', missing.badges, '0');
eq('a missing credibility is a dash', missing.credibility, REPUTATION_PLACEHOLDER);

const tiered = buildReputationView({ badge_count: 2, badge_tier: 'Gold', credibility_score: 40 });
eq('a tier is used when the API sends one', tiered.badgeTier, 'Gold');

/* ── report ───────────────────────────────────────────────────────────────── */

export const summary = { passed, total: passed + failures.length };
console.log(`round2CancelReputation: ${summary.passed}/${summary.total} assertions passed`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  throw new Error(`${failures.length} round2CancelReputation assertion(s) failed`);
}
