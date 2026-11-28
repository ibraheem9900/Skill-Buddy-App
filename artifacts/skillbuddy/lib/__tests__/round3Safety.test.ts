import {
  BANNER_PRIORITY,
  otherBanners,
  pickVisibleBanner,
  type BannerCandidate,
} from '../../lib/reminderBanners';
import { shouldShowWelcome, welcomeActionRoute, welcomeStorageKey } from '../../lib/welcomeBanner';
import { EMERGENCY_NUMBER, canDial, emergencyDialUrl, dialFailureMessage } from '../../lib/sos';
import {
  BLOCK_ACTIONS_WITHOUT_DOCS,
  DOCUMENT_TYPES,
  REQUIRED_DOCUMENTS,
  documentsGate,
  documentsProgressLabel,
  missingRequiredDocuments,
} from '../../lib/requiredDocuments';
import {
  canSubmitSupportTicket,
  buildSupportTicketPayload,
  supportCounter,
  validateSupportMessage,
} from '../../lib/supportTicket';
import {
  buildMetricTiles,
  formatEuroCents,
  formatMinutes,
  formatRate,
  formatRating,
} from '../../lib/performanceMetrics';
import {
  PILOT_APPLICATION_STEPS,
  canLeaveStep,
  nextStep,
  previousStep,
  shouldShowJoinPilot,
} from '../../lib/joinPilot';

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];
function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}
const t = (key: string, opts?: Record<string, unknown>) => {
  if (!opts) return key;
  if ('n' in opts) return `${key}:${opts.n}`;
  if ('done' in opts) return `${key}:${opts.done}`;
  return key;
};

/* ── Banner queue ─────────────────────────────────────────────────────────── */

const payment: BannerCandidate = { kind: 'payment', id: 'p1', title: 'Pay', urgency: 1 };
const reminder: BannerCandidate = { kind: 'reminder', id: 'j1', title: 'Job' };
const docs: BannerCandidate = { kind: 'documents', id: 'documents', title: 'Docs' };
const welcome: BannerCandidate = { kind: 'welcome', id: 'welcome', title: 'Hi' };

eq('payment beats everything', pickVisibleBanner([welcome, docs, reminder, payment])?.id, 'p1');
eq('appointment beats documents and welcome', pickVisibleBanner([welcome, docs, reminder])?.id, 'j1');
eq('documents beat the welcome banner', pickVisibleBanner([welcome, docs])?.id, 'documents');
eq('welcome wins alone', pickVisibleBanner([welcome])?.id, 'welcome');
eq('no candidates → no banner', pickVisibleBanner([]), null);
eq('priority order is fixed', BANNER_PRIORITY.payment > BANNER_PRIORITY.reminder, true);
eq('reminder beats documents', BANNER_PRIORITY.reminder > BANNER_PRIORITY.documents, true);
eq('documents beat welcome', BANNER_PRIORITY.documents > BANNER_PRIORITY.welcome, true);
const urgentPayment: BannerCandidate = { kind: 'payment', id: 'p2', title: 'Pay now', urgency: 5 };
eq('more urgent payment wins', pickVisibleBanner([payment, urgentPayment])?.id, 'p2');
eq('winner is independent of array order', pickVisibleBanner([payment, welcome, docs])?.id, 'p1');
eq('others exclude the winner', otherBanners([payment, reminder, docs], payment).length, 2);
eq('others are sorted', otherBanners([docs, reminder], null)[0].kind, 'reminder');

/* ── Welcome banner ───────────────────────────────────────────────────────── */

const base = { signedIn: true, userId: 7, storedSeenValue: null, hasLoaded: true };
eq('shows once for a new user', shouldShowWelcome(base), true);
eq('does not show after dismissal', shouldShowWelcome({ ...base, storedSeenValue: 'true' }), false);
eq('does not show before storage is read', shouldShowWelcome({ ...base, hasLoaded: false }), false);
eq('does not show when signed out', shouldShowWelcome({ ...base, signedIn: false }), false);
eq('does not show without a user id', shouldShowWelcome({ ...base, userId: null }), false);
eq('storage key is per user', welcomeStorageKey(7).endsWith('.7'), true);
eq('no key for a blank id', welcomeStorageKey(' '), '');
eq('client action opens post-job', welcomeActionRoute('CLIENT'), '/job/post');
eq('pilot action opens the jobs feed', welcomeActionRoute('PROVIDER'), '/(tabs)/jobs');

/* ── SOS ──────────────────────────────────────────────────────────────────── */

eq('emergency number is 112', EMERGENCY_NUMBER, '112');
eq('dial url is tel:112', emergencyDialUrl(), 'tel:112');
eq('dialing needs confirmation', canDial(false), false);
eq('confirmed press may dial', canDial(true), true);
eq('failure message is friendly', dialFailureMessage((key) => key), 'sos_failed');

/* ── Required documents ───────────────────────────────────────────────────── */

eq('three required documents', REQUIRED_DOCUMENTS.length, 3);
eq('permit front type', DOCUMENT_TYPES.residencePermitFront as string, 'residence_permit_front');
eq('permit back type', DOCUMENT_TYPES.residencePermitBack as string, 'residence_permit_back');
eq('face video type', DOCUMENT_TYPES.faceVideo as string, 'face_video');
eq('nothing missing when all submitted', missingRequiredDocuments([
  { type: 'residence_permit_front', status: 'pending' },
  { type: 'residence_permit_back', status: 'approved' },
  { type: 'face_video', status: 'pending' },
]).length, 0);
eq('missing when nothing submitted', missingRequiredDocuments([]).length, 3);
eq('rejected counts as missing', missingRequiredDocuments([
  { type: 'residence_permit_front', status: 'rejected' },
  { type: 'residence_permit_back', status: 'approved' },
  { type: 'face_video', status: 'approved' },
]).length, 1);
eq('blocking is off by default', BLOCK_ACTIONS_WITHOUT_DOCS, false);
eq('default gate is banner only', documentsGate([]).gate, 'banner');
eq('blocking gate when enabled', documentsGate([], true).gate, 'block');
eq('no gate when complete', documentsGate([
  { type: 'residence_permit_front', status: 'approved' },
  { type: 'residence_permit_back', status: 'approved' },
  { type: 'face_video', status: 'approved' },
]).gate, 'none');
eq('progress copy', documentsProgressLabel(t, [{ type: 'face_video', status: 'pending' }]), 'docs_progress:1');

/* ── Support ticket ───────────────────────────────────────────────────────── */

eq('required message', validateSupportMessage('   '), 'required');
eq('too short', validateSupportMessage('short'), 'too_short');
eq('ten characters is fine', validateSupportMessage('0123456789'), null);
eq('too long', validateSupportMessage('x'.repeat(2001)), 'too_long');
eq('cannot submit without a topic', canSubmitSupportTicket({ topic: null, message: '0123456789', hasScreenshot: false }), false);
eq('cannot submit a short message', canSubmitSupportTicket({ topic: 'safety', message: 'short', hasScreenshot: false }), false);
eq('valid draft submits', canSubmitSupportTicket({ topic: 'payments', message: '0123456789', hasScreenshot: true }), true);
eq('counter', supportCounter('abc'), '3/2000');
const payload = buildSupportTicketPayload({
  topic: 'job_issue',
  message: '  A real problem here  ',
  role: 'PROVIDER',
  name: '  Test  ',
  email: ' t@example.com ',
  appVersion: '1.0.2',
});
eq('payload trims the message', payload.message, 'A real problem here');
eq('payload trims the name', payload.name, 'Test');
eq('payload trims the email', payload.email, 't@example.com');
eq('payload keeps the role', payload.role, 'PROVIDER');

/* ── Performance metrics ──────────────────────────────────────────────────── */

eq('rating keeps one decimal', formatRating(4.84), '4.8');
eq('rating clamps to five', formatRating(7), '5.0');
eq('missing rating is a dash', formatRating(null), '—');
eq('fraction rate becomes percent', formatRate(0.92), '92 %');
eq('percent stays percent', formatRate(87), '87 %');
eq('missing rate is a dash', formatRate(undefined), '—');
eq('minutes', formatMinutes(12.4), '12 min');
eq('under a minute', formatMinutes(0.4), '<1 min');
eq('cents become euro', formatEuroCents(123456), '€1234.56');
eq('missing income is a dash', formatEuroCents(null), '—');

const tiles = buildMetricTiles(
  {
    star_rating: 4.8,
    total_reviews: 12,
    total_jobs_completed: 30,
    acceptance_rate: 0.9,
    response_time_avg: 8,
    credibility_score: 74,
    badge_count: 3,
    badge_tier: 'Gold',
    monthly_income_cents: 54000,
  },
  'month'
);
eq('ten tiles', tiles.length, 10);
const tile = (key: string) => tiles.find((entry) => entry.key === key)!;
eq('rating tile uses a star', tile('rating').value, '4.8 ★');
eq('response tile', tile('response').value, '8 min');
eq('badge tile has the tier', tile('badges').value, '3 · Gold');
eq('income tile', tile('income').value, '€540.00');
eq('on-time is unavailable', tile('on_time').available, false);
eq('cancellation is unavailable', tile('cancellation').available, false);
eq('on-time renders a dash', tile('on_time').value, '—');
eq('null source does not throw', buildMetricTiles(null, 'all').length, 10);

/* ── Join pilot ───────────────────────────────────────────────────────────── */

eq('hidden while the profile status is loading', shouldShowJoinPilot({ activeRole: 'CLIENT', providerProfileStatus: 'loading', hasProviderProfile: false }), false);
eq('hidden on an error (never guess)', shouldShowJoinPilot({ activeRole: 'CLIENT', providerProfileStatus: 'error', hasProviderProfile: false }), false);
eq('hidden for a pilot', shouldShowJoinPilot({ activeRole: 'PROVIDER', providerProfileStatus: 'none', hasProviderProfile: false }), false);
eq('shown to a client with no pilot profile', shouldShowJoinPilot({ activeRole: 'CLIENT', providerProfileStatus: 'none', hasProviderProfile: false }), true);
eq('hidden once any pilot profile exists', shouldShowJoinPilot({ activeRole: 'CLIENT', providerProfileStatus: 'ready', hasProviderProfile: true }), false);
eq('six application steps', PILOT_APPLICATION_STEPS.length, 6);
eq('personal first', PILOT_APPLICATION_STEPS[0], 'personal');
eq('review last', PILOT_APPLICATION_STEPS[5], 'review');
eq('next after personal is skills', nextStep('personal'), 'skills');
eq('no next after review', nextStep('review'), null);
eq('previous before personal is none', previousStep('personal'), null);
eq('skills need a primary skill', canLeaveStep('skills', { personalComplete: true, primarySkillId: null, permitSubmitted: true, faceSubmitted: true }), false);
eq('certification is optional', canLeaveStep('certification', { personalComplete: true, primarySkillId: 3, permitSubmitted: false, faceSubmitted: false }), true);
eq('permit must be submitted', canLeaveStep('permit', { personalComplete: true, primarySkillId: 3, permitSubmitted: false, faceSubmitted: true }), false);

/* ── Report ───────────────────────────────────────────────────────────────── */

if (failures.length > 0) {
  console.log(`✗ round3Safety: ${failures.length} failure(s)`);
  failures.forEach((failure) => console.log(`  - ${failure}`));
}
console.log(`round3Safety: ${passed}/${passed + failures.length} assertions passed`);
