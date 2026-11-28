/**
 * iban.ts — IBAN normalisation, structural validation and masking.
 *
 * No network, no logging: the IBAN is only ever held long enough to validate
 * and send. `maskIban` is the ONLY representation the UI should persist.
 */

/** Official lengths (ISO 13616) for the countries the app supports + common EU. */
const IBAN_LENGTHS: Record<string, number> = {
  AT: 20, BE: 16, BG: 22, HR: 21, CY: 28, CZ: 24, DK: 18, EE: 20, FI: 18,
  FR: 27, DE: 22, GR: 27, HU: 28, IE: 22, IT: 27, LV: 21, LT: 20, LU: 20,
  MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SK: 24, SI: 19, ES: 24,
  SE: 24, GB: 22, CH: 21,
};

export function normalizeIban(value: string | null | undefined): string {
  return (value ?? '').replace(/[\s-]/g, '').toUpperCase();
}

/** Country-specific length, or null when the country is unknown to this table. */
export function ibanLengthFor(country: string): number | null {
  const code = (country ?? '').toUpperCase();
  return Object.prototype.hasOwnProperty.call(IBAN_LENGTHS, code) ? IBAN_LENGTHS[code] : null;
}

/** ISO 7064 mod-97 over the rearranged string. */
export function ibanChecksumValid(normalized: string): boolean {
  const value = normalizeIban(normalized);
  if (value.length < 5 || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(value)) return false;

  const rearranged = value.slice(4) + value.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const chunk = /[0-9]/.test(char)
      ? char
      : String(char.charCodeAt(0) - 55);
    for (const digit of chunk) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

export type IbanError = 'required' | 'format' | 'country' | 'length' | 'checksum';

export interface IbanValidation {
  valid: boolean;
  normalized: string;
  country: string;
  error: IbanError | null;
}

export function validateIban(value: string | null | undefined): IbanValidation {
  const normalized = normalizeIban(value);
  if (normalized.length === 0) {
    return { valid: false, normalized, country: '', error: 'required' };
  }
  const country = normalized.slice(0, 2);
  const base = { normalized, country };
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]*$/.test(normalized)) {
    return { ...base, valid: false, error: 'format' };
  }
  const expected = ibanLengthFor(country);
  if (expected === null) return { ...base, valid: false, error: 'country' };
  if (normalized.length !== expected) return { ...base, valid: false, error: 'length' };
  if (!ibanChecksumValid(normalized)) return { ...base, valid: false, error: 'checksum' };
  return { ...base, valid: true, error: null };
}

/** `EE382200221020145685` → `EE38 2200 2210 2014 5685`. */
export function formatIban(value: string | null | undefined): string {
  const normalized = normalizeIban(value);
  return normalized.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * `EE38 •••• •••• •••• 1234`: country + check digits stay visible, the middle
 * is hidden, the last four identify the account.
 */
export function maskIban(value: string | null | undefined): string {
  const normalized = normalizeIban(value);
  if (normalized.length < 8) return '••••';
  const head = normalized.slice(0, 4);
  const last4 = normalized.slice(-4);
  return `${head} •••• •••• •••• ${last4}`;
}

/** IBANs are stored without spaces, uppercase. */
export function ibanChanged(previous: string | null | undefined, next: string): boolean {
  return normalizeIban(previous) !== normalizeIban(next);
}
