/**
 * lib/bidsAdapter — GET /jobs/{id}/bids → the Bids screen's UI model.
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import {
  MAX_BID_CENTS,
  adaptArrivals,
  adaptAvatarUrl,
  adaptBid,
  adaptDistance,
  adaptPrice,
  adaptStatus,
  adaptStatusLabelKey,
  formatCents,
  groupBids,
  resetAdapterWarnings,
} from '../bidsAdapter';
import type { BidResponse, JobBidsResponse } from '@/types';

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

const FALLBACK = 'SkillBuddy';

function baseBid(overrides: Partial<BidResponse> = {}): BidResponse {
  const provider = {
    id: 7,
    name: 'Mari Tamm',
    profile_photo_url: 'https://cdn.example.com/mari.jpg',
    star_rating: 4.53,
    badge_count: 3,
    badge_tier: 'Gold',
    credibility_score: 80,
    acceptance_rate: 92,
    response_time_avg: 14,
    total_jobs_completed: 31,
  };
  return {
    id: 11,
    job_id: 42,
    provider: { ...provider, ...(overrides.provider ?? {}) },
    offered_price: '45',
    total_eta_minutes: 90,
    milestones: [],
    message: 'I can be there early.',
    status: 'PENDING',
    is_favourite: false,
    favourited_at: null,
    distance_km: '1.35',
    distance_score: 10,
    star_rating_score: 9,
    badge_tier_score: 8,
    credibility_score: 7,
    total_score: 34,
    is_recommended: true,
    accepted_at: null,
    rejected_at: null,
    rejection_reason: null,
    withdrawn_at: null,
    expired_at: null,
    expiry_reason: null,
    created_at: '2026-11-24T10:24:37Z',
    updated_at: '2026-11-24T10:24:37Z',
    ...overrides,
  } as BidResponse;
}

/* ── price ────────────────────────────────────────────────────────────────── */
const normal = adaptPrice('45');
eq('money becomes integer cents', normal.cents, 4500);
eq('a whole euro keeps no decimals in en', normal.label, '€45');
eq('cents are kept when present', adaptPrice('45.5').label, '€45.50');
eq('two decimals survive', adaptPrice('45.55').label, '€45.55');
eq('comma locales use a comma', formatCents(4555, 'et'), '45,55 €');
eq('the ceiling is €100 000', MAX_BID_CENTS, 10000000);
eq('an absurd price is rejected', adaptPrice('1e600').cents, null);
eq('a very long digit string is rejected', adaptPrice('0'.repeat(600) + '45').cents, null);
eq('an empty price is rejected', adaptPrice('').cents, null);
eq('a negative price is rejected', adaptPrice('-5').cents, null);
eq('zero is rejected', adaptPrice('0').cents, null);
eq('garbage is rejected', adaptPrice('abc').cents, null);
eq('null is rejected', adaptPrice(null).cents, null);
eq('above the ceiling is rejected', adaptPrice('100000.01').cents, null);
eq('exactly at the ceiling is allowed', adaptPrice('100000').cents, MAX_BID_CENTS);
eq('a rejected price has no label', adaptPrice('abc').label, null);

/* ── distance ─────────────────────────────────────────────────────────────── */
eq('under a kilometre is metres', adaptDistance('0.3', 'en'), '300 m');
eq('a long padded decimal still parses', adaptDistance('000000000000000000000.16', 'en'), '160 m');
eq('kilometres keep one decimal', adaptDistance('1.24', 'en'), '1.2 km');
eq('a whole kilometre has no decimal', adaptDistance('3.0', 'en'), '3 km');
eq('comma locale distance', adaptDistance('1.24', 'lv'), '1,2 km');
eq('a null distance is null', adaptDistance(null, 'en'), null);
eq('a negative distance is null', adaptDistance('-2', 'en'), null);
eq('an absurd distance is null', adaptDistance('9'.repeat(600), 'en'), null);

/* ── avatar ───────────────────────────────────────────────────────────────── */
eq('https passes through', adaptAvatarUrl('https://x.test/a.png'), 'https://x.test/a.png');
eq('http is upgraded', adaptAvatarUrl('http://x.test/a.png'), 'https://x.test/a.png');
eq('a relative key is dropped', adaptAvatarUrl('uploads/a.png'), null);
eq('an empty url is null', adaptAvatarUrl('   '), null);
eq('a null url is null', adaptAvatarUrl(null), null);

/* ── status ───────────────────────────────────────────────────────────────── */
eq('an upper-case status is kept', adaptStatus('PENDING'), 'PENDING');
eq('a lower-case status is normalised', adaptStatus('accepted'), 'ACCEPTED');
eq('an unknown status is UNKNOWN', adaptStatus('SHORT_LISTED'), 'UNKNOWN');
eq('an unknown status has no label key', adaptStatusLabelKey('SHORT_LISTED'), null);
check('a known status has a label key', adaptStatusLabelKey('PENDING') !== null);

/* ── the whole model ──────────────────────────────────────────────────────── */
resetAdapterWarnings();
const ui = adaptBid(baseBid(), 'en', FALLBACK);
eq('id is carried', ui.id, 11);
eq('provider id is carried', ui.providerId, 7);
eq('name is the provider name', ui.name, 'Mari Tamm');
// The app's existing avatar language: first + last initial.
  eq('initial comes from the name', ui.avatarInitial, 'MT');
eq('photo is absolute', ui.avatarUrl, 'https://cdn.example.com/mari.jpg');
eq('price label', ui.priceLabel, '€45');
eq('price cents', ui.priceCents, 4500);
eq('distance label', ui.distanceLabel, '1.4 km');
eq('rating is one decimal', ui.ratingLabel, '4.5');
eq('badges count', ui.badgesCount, 3);
eq('jobs completed', ui.jobsCompleted, 31);
eq('acceptance is a percentage', ui.acceptancePercent, 92);
eq('response time is minutes', ui.responseMinutes, 14);
eq('pending is pending', ui.isPending, true);
eq('submitted iso is kept', ui.submittedIso, '2026-11-24T10:24:37Z');
eq('the message survives', ui.message, 'I can be there early.');

/* null photo / message / no history */
const bare = adaptBid(
  baseBid({
    provider: { ...baseBid().provider, profile_photo_url: null, response_time_avg: 0 },
    message: null,
  }),
  'en',
  FALLBACK
);
eq('a null photo means no url', bare.avatarUrl, null);
eq('the initial is still shown', bare.avatarInitial, 'MT');
eq('a null message is null', bare.message, null);
eq('zero response time means no data', bare.responseMinutes, null);

/* an unnamed provider falls back */
const unnamed = adaptBid(baseBid({ provider: { ...baseBid().provider, name: '' } }), 'en', FALLBACK);
eq('an empty name uses the fallback', unnamed.name, FALLBACK);
check('the fallback still has an initial', unnamed.avatarInitial.length > 0);

/* a malformed row never throws */
const broken = adaptBid(
  { id: 99, job_id: 42, offered_price: 'nope', status: 'WEIRD' } as unknown as BidResponse,
  'en',
  FALLBACK
);
eq('a malformed price is null', broken.priceLabel, null);
eq('a malformed status is UNKNOWN', broken.status, 'UNKNOWN');
eq('a malformed score-less row still has an id', broken.id, 99);
eq('a missing provider name falls back', broken.name, FALLBACK);

/* ── arrivals ─────────────────────────────────────────────────────────────── */
eq('no milestones means no rows', adaptArrivals(baseBid()).length, 0);
const withDays = adaptArrivals(
  baseBid({
    milestones: [
      { milestone_id: 5, sequence: 2, scheduled_date: '2026-11-25', arrival_time: '09:30', arrival_at: '2026-11-25T09:30:00Z', eta_minutes: 120, ends_at: '2026-11-25T11:30:00Z', message: null },
      { milestone_id: 4, sequence: 1, scheduled_date: '2026-11-24', arrival_time: '08:00', arrival_at: '2026-11-24T08:00:00Z', eta_minutes: 120, ends_at: '2026-11-24T10:00:00Z', message: null },
    ],
  })
);
eq('one row per day', withDays.length, 2);
eq('rows are ordered by day number', withDays[0].dayNumber, 1);
eq('the second row follows', withDays[1].dayNumber, 2);
eq('the time is minutes of day', withDays[1].minutes, 570);

/* ── groups ───────────────────────────────────────────────────────────────── */
const emptyGroups = groupBids(null);
eq('a null response is empty', emptyGroups.recommended.length, 0);
eq('a null response counts zero', emptyGroups.total, 0);

const duplicate = baseBid({ id: 3 });
const response: JobBidsResponse = {
  job_id: 42,
  recommended: [duplicate, baseBid({ id: 1 })],
  other_offers: [baseBid({ id: 3 }), baseBid({ id: 2 })],
  favourites: [baseBid({ id: 1 }), baseBid({ id: 4 })],
  total_bids: 4,
};
const groups = groupBids(response);
eq('recommended keeps both of its rows', groups.recommended.length, 2);
eq('a duplicate in other_offers is dropped', groups.otherOffers.map((b) => b.id).join(','), '2');
eq('favourites keep only the offers not shown above', groups.favouritesOnly.map((b) => b.id).join(','), '4');
eq('the server total is used as-is', groups.total, 4);

const allEmpty = groupBids({ job_id: 1, recommended: [], other_offers: [], favourites: [], total_bids: 0 });
eq('all groups can be empty', allEmpty.recommended.length + allEmpty.otherOffers.length + allEmpty.favouritesOnly.length, 0);

console.log(`bidsAdapter: ${passed}/${passed + failures.length} assertions passed`);
