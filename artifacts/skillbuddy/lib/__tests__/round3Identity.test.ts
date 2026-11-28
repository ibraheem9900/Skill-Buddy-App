import {
  formatIban,
  ibanChanged,
  ibanChecksumValid,
  ibanLengthFor,
  maskIban,
  normalizeIban,
  validateIban,
} from '../../lib/iban';
import {
  cardBrandLabel,
  describeCard,
  formatCardExpiry,
  isSafeCardSummary,
  maskCardNumber,
} from '../../lib/cardDisplay';
import { normalizeVerificationStatus, reuploadDocumentLabels, verificationSheetBody, verificationView } from '../../lib/verification';
import {
  PERMIT_GALLERY_ALLOWED,
  canSubmitPermit,
  nextPermitSide,
  permitStepCopy,
  permitUploadFields,
  validatePermitFile,
} from '../../lib/permitCapture';
import {
  FACE_COUNTDOWN_SECONDS,
  FACE_RECORDING_MS,
  FACE_VIDEO_OPTIONS,
  canStartCapture,
  countdownLabel,
  recordingRemainingMs,
  shouldStopRecording,
} from '../../lib/faceCapture';

declare const console: { log: (msg: string) => void };
declare const require: (id: string) => any;
declare const __dirname: string;

let passed = 0;
const failures: string[] = [];
function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}
function ok(label: string, value: boolean) {
  eq(label, value, true);
}

/* ── IBAN ─────────────────────────────────────────────────────────────────── */

const EE = 'EE382200221020145685';
ok('EE IBAN is valid', validateIban(EE).valid);
eq('EE length is 20', validateIban(EE).normalized.length, 20);
eq('EE country is read', validateIban(EE).country, 'EE');
eq('lowercase and spaces normalise', normalizeIban(' ee38 2200 2210 2014 5685 '), EE);
eq('spaces are formatted back in groups of four', formatIban(EE), 'EE38 2200 2210 2014 5685');
eq('mask keeps head and last four', maskIban(EE), 'EE38 •••• •••• •••• 5685');
eq('mask of junk is neutral', maskIban('XX'), '••••');
eq('checksum passes', ibanChecksumValid(EE), true);
eq('one wrong digit fails the checksum', ibanChecksumValid('EE382200221020145686'), false);
eq('empty is required', validateIban('').error, 'required');
eq('junk is a format error', validateIban('12').error, 'format');
eq('unknown country', validateIban('ZZ00 1234').error, 'country');
eq('wrong length for EE', validateIban('EE38220022102014568').error, 'length');
eq('DE 22 digits valid', validateIban('DE89370400440532013000').valid, true);
eq('LT length is 20', ibanLengthFor('LT'), 20);
eq('DE length is 22', ibanLengthFor('de'), 22);
eq('unknown length is null', ibanLengthFor('ZZ'), null);
eq('same IBAN with spaces is unchanged', ibanChanged(EE, 'EE38 2200 2210 2014 5685'), false);
eq('different IBAN changed', ibanChanged(EE, 'DE89370400440532013000'), true);

/* ── Card display ─────────────────────────────────────────────────────────── */

eq('mask four groups', maskCardNumber('1234'), '•••• •••• •••• 1234');
eq('mask ignores a longer string', maskCardNumber('4242424242421234'), '•••• •••• •••• 1234');
eq('mask of empty is neutral', maskCardNumber(''), '•••• •••• •••• ••••');
eq('brand visa', cardBrandLabel('visa'), 'Visa');
eq('brand fallback', cardBrandLabel('unknown'), 'Card');
eq('expiry shortens a 4-digit year', formatCardExpiry('12/2028'), '12/28');
eq('expiry keeps MM/YY', formatCardExpiry('04/29'), '04/29');
eq('bad expiry is empty', formatCardExpiry('2028'), '');
eq(
  'describeCard is brand + masked + expiry',
  describeCard({ brand: 'mastercard', last4: '4444', expiry: '12/28' }),
  'Mastercard · •••• •••• •••• 4444 · 12/28'
);
eq('safe summary needs four digits', isSafeCardSummary({ last4: '1234' }), true);
eq('full PAN is not a safe summary', isSafeCardSummary({ last4: '4242424242' }), false);

/* ── Verification status ──────────────────────────────────────────────────── */

eq('unknown status is pending', normalizeVerificationStatus('something'), 'pending');
eq('null is pending', normalizeVerificationStatus(null), 'pending');
eq('approved alias', normalizeVerificationStatus('VERIFIED'), 'approved');
eq('reupload alias', normalizeVerificationStatus('needs_reupload'), 'reupload');
eq('rejected alias', normalizeVerificationStatus('declined'), 'rejected');
eq('pending pill is yellow-toned', verificationView('pending').tone, 'warning');
eq('approved pill is green-toned', verificationView('approved').tone, 'success');
eq('rejected pill is red-toned', verificationView('rejected').tone, 'destructive');
eq('reupload is yellow-toned', verificationView('reupload').tone, 'warning');
eq('reupload has an action', verificationView('reupload').action, 'reupload');
eq('rejected points at support', verificationView('rejected').action, 'support');
eq('approved has no action', verificationView('approved').action, null);
eq('reason is shown only for rejected/reupload', verificationSheetBody(verificationView('pending'), 'x').showReason, false);
eq('rejected reason is shown', verificationSheetBody(verificationView('rejected'), ' Blurry ID ').reason, 'Blurry ID');
eq('document list trims and drops blanks', reuploadDocumentLabels([' front ', '', 'back']).join(','), 'front,back');
eq('missing document list is empty', reuploadDocumentLabels(null).length, 0);

/* ── Residence permit ─────────────────────────────────────────────────────── */

ok('gallery is disabled for the permit flow', PERMIT_GALLERY_ALLOWED === false);
eq('front first', nextPermitSide({ front: null, back: null }), 'front');
eq('back second', nextPermitSide({ front: { uri: 'a' }, back: null }), 'back');
eq('nothing left when both taken', nextPermitSide({ front: { uri: 'a' }, back: { uri: 'b' } }), null);
eq('both sides required', canSubmitPermit({ front: { uri: 'a' }, back: null }), false);
eq('both sides present submits', canSubmitPermit({ front: { uri: 'a' }, back: { uri: 'b' } }), true);
eq('oversized file rejected', validatePermitFile({ uri: 'a', fileSize: 6 * 1024 * 1024 }), 'size');
eq('pdf rejected', validatePermitFile({ uri: 'a', mimeType: 'application/pdf' }), 'type');
eq('jpeg accepted', validatePermitFile({ uri: 'a', mimeType: 'image/jpeg' }), null);
eq('front upload type', permitUploadFields('front').document_type, 'residence_permit_front');
eq('back upload type', permitUploadFields('back').document_type, 'residence_permit_back');
eq('capture is recorded as live', permitUploadFields('front').captured_via, 'live_camera');
eq('step copy for front', permitStepCopy((key, opts) => `${key}:${opts?.n}`, 'front').step, 'permit_step_of:1');

/* The flow must not import a gallery or document picker (source assertion). */
const permitSource = require('fs').readFileSync(
  require('path').join(__dirname, '..', '..', '..', '..', '..', 'app', 'kyc', 'capture-permit.tsx'),
  'utf8'
);
eq('capture screen has no image library', /launchImageLibrary|ImagePicker|launchCameraAsync/.test(permitSource), false);
eq('capture screen has no document picker', /DocumentPicker/.test(permitSource), false);
eq('capture screen uses expo-camera', /expo-camera/.test(permitSource), true);

/* ── Face capture timing ──────────────────────────────────────────────────── */

eq('countdown starts at 3', FACE_COUNTDOWN_SECONDS, 3);
eq('countdown shows 3 at start', countdownLabel(0), '3');
eq('countdown shows 2 after one second', countdownLabel(1000), '2');
eq('countdown shows 1 after two seconds', countdownLabel(2000), '1');
eq('countdown ends', countdownLabel(3000), null);
eq('recording stops at three seconds', shouldStopRecording(FACE_RECORDING_MS), true);
eq('recording continues before three seconds', shouldStopRecording(2900), false);
eq('remaining at 1s', recordingRemainingMs(1000), 2000);
eq('remaining never negative', recordingRemainingMs(5000), 0);
eq('cannot start before consent', canStartCapture(false, true), false);
eq('cannot start without permission', canStartCapture(true, false), false);
eq('starts with consent and permission', canStartCapture(true, true), true);
eq('video is muted (no audio)', FACE_VIDEO_OPTIONS.mute, true);
eq('video max duration is 3s', FACE_VIDEO_OPTIONS.maxDurationSeconds, 3);

/* ── Report ───────────────────────────────────────────────────────────────── */

if (failures.length > 0) {
  console.log(`✗ round3Identity: ${failures.length} failure(s)`);
  failures.forEach((failure) => console.log(`  - ${failure}`));
}
console.log(`round3Identity: ${passed}/${passed + failures.length} assertions passed`);
