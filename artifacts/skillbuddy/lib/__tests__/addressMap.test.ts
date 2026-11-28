/**
 * The map pin's rules, unit tested without a phone, a map or a network.
 *
 *   • the 30 m address-refresh threshold (the "Akadeemia tee 15 → 11/2" case);
 *   • a house number Google does not return is never blanked;
 *   • only a GESTURE-end region change may trigger a reverse geocode;
 *   • the runtime map guard (native view manager AND key);
 *   • the postal-code fallback trigger;
 *   • the backend's 20-character house_number limit;
 *   • the EAS build guard that refuses a keyless Android build.
 */
import {
  HOUSE_NUMBER_MAX_LENGTH,
  houseNumberTooLong,
  isMapAvailable,
  mergePinFields,
  needsPostalCode,
  regionChangeIsGesture,
  shouldRefreshAddress,
} from '../mapPin';

declare const require: (id: string) => any;
declare const process: { cwd: () => string };
declare const console: { log: (msg: string) => void };

/** The real guard module app.config.js uses — required from the source tree. */
const mapsGuard = require(`${process.cwd()}/config/mapsGuard.js`) as {
  mapsKeyFromEnv: (env: Record<string, string | undefined>) => string;
  assertMapsKeyForBuild: (env: Record<string, string | undefined>) => boolean;
};

let passed = 0;
const failures: string[] = [];

function check(label: string, condition: boolean) {
  if (condition) passed += 1;
  else failures.push(label);
}

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

const SEARCHED = { latitude: 59.396799, longitude: 24.6642473 };
/** ~20 m north of SEARCHED (inside one building). */
const NEARBY = { latitude: SEARCHED.latitude + 0.00018, longitude: SEARCHED.longitude };
/** ~150 m north (a different building). */
const FURTHER = { latitude: SEARCHED.latitude + 0.00135, longitude: SEARCHED.longitude };

/* ── 30 m refresh rule ────────────────────────────────────────────────────── */

check('with no previous address the pin always resolves', shouldRefreshAddress(null, SEARCHED));
check('the same point does not refresh the address', !shouldRefreshAddress(SEARCHED, SEARCHED));
check('a 20 m nudge keeps the address text', !shouldRefreshAddress(SEARCHED, NEARBY));
check('a 150 m move refreshes the address text', shouldRefreshAddress(SEARCHED, FURTHER));
check(
  'the threshold is exactly ADDRESS_REFRESH_MIN_METERS (30 m)',
  !shouldRefreshAddress(
    SEARCHED,
    { latitude: SEARCHED.latitude + 0.0002, longitude: SEARCHED.longitude },
    30
  ) && shouldRefreshAddress(SEARCHED, NEARBY, 5)
);
eq(
  'the defaults are the documented 30 m',
  shouldRefreshAddress(SEARCHED, NEARBY),
  false
);

/* ── Pin result merge ─────────────────────────────────────────────────────── */

const typed = { street: 'Akadeemia tee', houseNumber: '15', postalCode: '12618' };

const streetOnlyPin = mergePinFields(typed, {
  street: 'Akadeemia tee',
  houseNumber: '',
  postalCode: '',
});
eq('a street-only pin keeps the house number', streetOnlyPin.houseNumber, '15');
eq('a street-only pin keeps the postal code', streetOnlyPin.postalCode, '12618');
eq('the street still follows the pin', streetOnlyPin.street, 'Akadeemia tee');

const fullPin = mergePinFields(typed, {
  street: 'Akadeemia tee',
  houseNumber: '11/2',
  postalCode: '12616',
});
eq('a known house number follows the pin', fullPin.houseNumber, '11/2');
eq('a known postal code follows the pin', fullPin.postalCode, '12616');

const noResult = mergePinFields(typed, null);
eq('no reverse result leaves every field untouched', noResult.houseNumber, '15');
eq('no reverse result keeps the street', noResult.street, 'Akadeemia tee');

/* ── Gesture filter ───────────────────────────────────────────────────────── */

check('a real gesture is accepted', regionChangeIsGesture({ isGesture: true }));
check('a programmatic move is ignored', !regionChangeIsGesture({ isGesture: false }));
check('missing details are ignored', !regionChangeIsGesture(undefined));
check('null details are ignored', !regionChangeIsGesture(null));

/* ── Runtime guard ────────────────────────────────────────────────────────── */

check('native view + key → map available', isMapAvailable(true, true));
check('no key → map unavailable', !isMapAvailable(true, false));
check('no native view manager → map unavailable', !isMapAvailable(false, true));
check('neither → map unavailable', !isMapAvailable(false, false));

/* ── Postal fallback + house number limit ─────────────────────────────────── */

check('a missing postal code triggers the fallback', needsPostalCode({ ...typed, postalCode: '' }));
check('a known postal code needs no fallback', !needsPostalCode(typed));
check('20 characters is allowed', !houseNumberTooLong('a'.repeat(HOUSE_NUMBER_MAX_LENGTH)));
check('21 characters is refused', houseNumberTooLong('a'.repeat(HOUSE_NUMBER_MAX_LENGTH + 1)));
check('trailing spaces do not count', !houseNumberTooLong('11/2   '));

/* ── EAS build guard (the old startup-crash prevention) ──────────────────── */

eq('an empty env yields no key', mapsGuard.mapsKeyFromEnv({}), '');
eq(
  'the key is trimmed',
  mapsGuard.mapsKeyFromEnv({ EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY: '  abc  ' }),
  'abc'
);

let threw = false;
try {
  mapsGuard.assertMapsKeyForBuild({ EAS_BUILD: 'true' });
} catch {
  threw = true;
}
check('an EAS build without the key throws', threw);

threw = false;
try {
  mapsGuard.assertMapsKeyForBuild({
    EAS_BUILD: 'true',
    EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY: 'test-key',
  });
} catch {
  threw = true;
}
check('an EAS build with the key does not throw', !threw);

threw = false;
try {
  mapsGuard.assertMapsKeyForBuild({});
  mapsGuard.assertMapsKeyForBuild({ EAS_BUILD: 'false' });
} catch {
  threw = true;
}
check('local dev and eas update never throw', !threw);

console.log(`addressMap: ${passed} checks, ${failures.length} failure(s)`);
for (const failure of failures) console.log(`  ✗ ${failure}`);
