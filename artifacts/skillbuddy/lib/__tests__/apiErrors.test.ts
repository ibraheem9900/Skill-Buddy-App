/**
 * lib/apiErrors — backend code / status → i18n key.
 * Run through the same harness as the other lib tests: `pnpm run test`.
 */
import { API_ERROR_KEYS, apiErrorCode, apiErrorKey } from '../apiErrors';
import en from '../../context/translations/en';
import de from '../../context/translations/de';
import et from '../../context/translations/et';
import lv from '../../context/translations/lv';
import lt from '../../context/translations/lt';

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

/* ── the mapping itself ───────────────────────────────────────────────────── */
eq('an unknown code on a 409 is not editable', apiErrorKey({ code: 'BRAND_NEW', status: 409 }), 'api_err_job_not_editable');
eq('the anytime rule has its own message', apiErrorKey({ code: 'SLOT_ANYTIME_EXCLUSIVE' }), 'api_err_slot_anytime_exclusive');
eq('a known code wins over the status', apiErrorKey({ code: 'SLOT_IN_PAST', status: 422 }), 'api_err_slot_in_past');
eq('a transport failure is the network message', apiErrorKey({ network: true, status: 500 }), 'api_err_network');
eq('no code and no status is generic', apiErrorKey({}), 'api_err_generic');
eq('403 without a code is the ownership message', apiErrorKey({ status: 403 }), 'api_err_not_job_owner');
eq('an empty code falls back to the status', apiErrorKey({ code: '   ', status: 409 }), 'api_err_job_not_editable');
eq('a Pydantic type alias maps too', apiErrorKey({ code: 'string_too_long' }), 'api_err_day_note_too_long');

/* ── code extraction ──────────────────────────────────────────────────────── */
eq('the structured wrapper yields its code', apiErrorCode({ error: { code: 'DAY_NOTE_TOO_LONG', message: 'x' } }), 'DAY_NOTE_TOO_LONG');
eq('a prefixed detail yields the code', apiErrorCode({ detail: 'SLOT_IN_PAST: the 08_11 window ended' }), 'SLOT_IN_PAST');
eq('a 422 detail array yields its type', apiErrorCode({ detail: [{ loc: ['body'], msg: 'x', type: 'string_too_long' }] }), 'string_too_long');
eq('plain prose is not a code', apiErrorCode({ detail: 'Job not found.' }), null);
eq('null body is null', apiErrorCode(null), null);
eq('a string body is null', apiErrorCode('nope'), null);

/* ── every key exists in all five dictionaries ────────────────────────────── */
const dictionaries: Record<string, Record<string, string>> = { en, de, et, lv, lt };
const keys = Array.from(new Set(Object.values(API_ERROR_KEYS)));
check('the map has at least 12 codes', keys.length >= 12);
for (const [locale, dictionary] of Object.entries(dictionaries)) {
  for (const key of keys) {
    const value = (dictionary as Record<string, string>)[key];
    check(`${locale} has a non-empty ${key}`, typeof value === 'string' && value.trim().length > 0);
  }
}
check('the network key exists everywhere', Object.values(dictionaries).every((d) => typeof d.api_err_network === 'string'));
check('the generic key exists everywhere', Object.values(dictionaries).every((d) => typeof d.api_err_generic === 'string'));

console.log(`apiErrors: ${passed}/${passed + failures.length} assertions passed`);
