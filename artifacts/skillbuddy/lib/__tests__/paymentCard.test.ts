import {
  brandLabel,
  detectCardBrand,
  digitsOnly,
  formatCardNumberInput,
  formatExpiryInput,
  isCvcValid,
  isExpiryValid,
  luhnCheck,
  maskLast4,
  parseExpiry,
  validateCardForm,
} from '../../features/payments/utils/cardValidation';

/**
 * CARD ENTRY RULES.
 *
 * The full card number only ever exists inside the form's own state: everything
 * this module returns is the BRAND and the LAST FOUR. These tests also prove the
 * form never calls a card invalid for empty input (it reports four inline
 * messages instead of throwing).
 */

declare const console: { log: (msg: string) => void };

let passed = 0;
const failures: string[] = [];

function eq<T>(label: string, actual: T, expected: T) {
  if (actual === expected) passed += 1;
  else failures.push(`${label} (got ${String(actual)}, want ${String(expected)})`);
}

/* ── Luhn ─────────────────────────────────────────────────────────────────── */

eq('the dummy test card passes Luhn', luhnCheck('4242 4242 4242 4242'), true);
eq('a mistyped digit fails Luhn', luhnCheck('4242 4242 4242 4241'), false);
eq('a half-typed number is not valid', luhnCheck('4242 42'), false);
eq('letters are ignored', luhnCheck('4242-4242-4242-4242'), true);
eq('an empty value is not valid', luhnCheck(''), false);
eq('digits only', digitsOnly('4242 4242'), '42424242');

/* ── Brand detection ──────────────────────────────────────────────────────── */

eq('visa', detectCardBrand('4242'), 'visa');
eq('mastercard (51-55)', detectCardBrand('5555 5555 5555 4444'), 'mastercard');
eq('mastercard (2-series)', detectCardBrand('2221 0000 0000 0009'), 'mastercard');
eq('amex', detectCardBrand('3782 822463 10005'), 'amex');
eq('discover', detectCardBrand('6011 1111 1111 1117'), 'discover');
eq('unknown prefix', detectCardBrand('9999'), 'unknown');
eq('empty', detectCardBrand(''), 'unknown');
eq('brand label', brandLabel('amex'), 'American Express');

/* ── Formatting as the user types ─────────────────────────────────────────── */

eq('groups of four', formatCardNumberInput('4242424242424242'), '4242 4242 4242 4242');
eq('keeps typed spaces', formatCardNumberInput('4242 4242'), '4242 4242');
eq('removes letters', formatCardNumberInput('4242a4242'), '4242 4242');
eq('amex is 4-6-5', formatCardNumberInput('378282246310005'), '3782 822463 10005');
eq('expiry adds the slash', formatExpiryInput('1228'), '12/28');
eq('expiry pads a single month', formatExpiryInput('2'), '02/');
eq('expiry clamps month 13', formatExpiryInput('1328'), '12/28');
eq('expiry accepts a pasted slash', formatExpiryInput('12/28'), '12/28');

/* ── Expiry: valid through the last day of its month ──────────────────────── */

const nov2026 = new Date(2026, 10, 22, 12).getTime();
eq('this year, this month is still valid', isExpiryValid('11/26', nov2026), true);
eq('last month is expired', isExpiryValid('10/26', nov2026), false);
eq('a past year is expired', isExpiryValid('12/25', nov2026), false);
eq('a future year is valid', isExpiryValid('04/29', nov2026), true);
eq('an empty expiry is invalid', isExpiryValid('', nov2026), false);
eq('parse expiry', JSON.stringify(parseExpiry('04/29')), JSON.stringify({ month: 4, year: 2029 }));

/* ── CVC ──────────────────────────────────────────────────────────────────── */

eq('3 digits', isCvcValid('123'), true);
eq('4 digits', isCvcValid('1234'), true);
eq('2 digits', isCvcValid('12'), false);
eq('5 digits', isCvcValid('12345'), false);
eq('letters', isCvcValid('12a'), false);

/* ── Whole form ───────────────────────────────────────────────────────────── */

const empty = validateCardForm({ number: '', expiry: '', cvc: '', name: '' }, nov2026);
eq('an empty form does not throw and is invalid', empty.valid, false);
eq('four inline messages', Object.keys(empty.errors).length, 4);
eq('no last four for an empty number', empty.last4, '');

const good = validateCardForm(
  { number: '4242 4242 4242 4242', expiry: '04/29', cvc: '123', name: 'MOCK CLIENT' },
  nov2026
);
eq('a valid card passes', good.valid, true);
eq('brand is returned', good.brand, 'visa');
eq('last four only', good.last4, '4242');
eq('no errors', Object.keys(good.errors).length, 0);

const badMonth = validateCardForm(
  { number: '4242 4242 4242 4242', expiry: '10/26', cvc: '123', name: 'MOCK CLIENT' },
  nov2026
);
eq('a past expiry is reported on the expiry field', badMonth.errors.expiry, 'pay_card_err_expiry');
eq('the rest of a valid form stays valid', badMonth.errors.number, undefined);

/* ── Masking: the only representation after entry ─────────────────────────── */

eq('masked last four', maskLast4('4242'), '•••• 4242');
eq('masked from a longer string', maskLast4('4242 4242 4242 1234'), '•••• 1234');
eq('no digits', maskLast4(''), '••••');

/* ── Report ───────────────────────────────────────────────────────────────── */

if (failures.length > 0) {
  console.log(`✗ paymentCard: ${failures.length} failure(s)`);
  failures.forEach((failure) => console.log(`  - ${failure}`));
}
console.log(`paymentCard: ${passed}/${passed + failures.length} assertions passed`);
