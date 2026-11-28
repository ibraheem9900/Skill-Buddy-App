/**
 * cardValidation.ts — card entry rules, in one pure module.
 *
 * PCI DSS: a full card number is only ever handled inside the entry form's own
 * state. This module validates it and returns the BRAND and the LAST FOUR; the
 * digits are never stored, never returned to a caller that persists them and
 * never logged. Nothing here touches `console`.
 *
 * Auto-formatting: the field is formatted as the user types (groups of four,
 * Amex 4-6-5), expiry becomes MM/YY, and the CVC is a 3–4 digit secret that the
 * form masks.
 */

import type { CardBrand } from '../types';

/** Digits only, whitespace/dashes removed. */
export function digitsOnly(value: string | null | undefined): string {
  return (value ?? '').replace(/[^\d]/g, '');
}

/** Brand from the number prefix (before the full number is even valid). */
export function detectCardBrand(value: string): CardBrand {
  const digits = digitsOnly(value);
  if (digits.length === 0) return 'unknown';
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'discover';
  return 'unknown';
}

/** The expected digit length for a brand (used for the "complete" hint only). */
export function expectedCardLength(brand: CardBrand): number {
  if (brand === 'amex') return 15;
  return 16;
}

/**
 * Luhn checksum. Accepts a formatted string; 12+ digits are required so a
 * half-typed number is never called valid. 4242 4242 4242 4242 passes.
 */
export function luhnCheck(value: string): boolean {
  const digits = digitsOnly(value);
  if (digits.length < 12 || digits.length > 19) return false;

  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Format as the user types: groups of four ("4242 4242 4242 4242"), groups of
 * 4-6-5 for Amex. Extra digits beyond the brand's length are dropped, so the
 * field cannot grow without bound.
 */
export function formatCardNumberInput(value: string): string {
  const brand = detectCardBrand(value);
  const limit = brand === 'amex' ? 15 : 19;
  const digits = digitsOnly(value).slice(0, limit);

  if (brand === 'amex') {
    const parts = [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)].filter(Boolean);
    return parts.join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** Format expiry as MM/YY while typing (a leading 2–9 gets a 0 prefix). */
export function formatExpiryInput(value: string): string {
  const digits = digitsOnly(value).slice(0, 4);
  if (digits.length === 0) return '';
  let month = digits.slice(0, 2);
  if (digits.length === 1) return Number(digits) > 1 ? `0${digits}/` : digits;
  if (Number(month) === 0) month = '01';
  if (Number(month) > 12) month = '12';
  if (digits.length === 2) return `${month}/`;
  return `${month}/${digits.slice(2, 4)}`;
}

/** `12/28` → { month: 12, year: 2028 } or null. */
export function parseExpiry(value: string): { month: number; year: number } | null {
  const digits = digitsOnly(value);
  if (digits.length !== 4) return null;
  const month = Number(digits.slice(0, 2));
  const shortYear = Number(digits.slice(2, 4));
  if (month < 1 || month > 12) return null;
  return { month, year: 2000 + shortYear };
}

/**
 * A card is valid through the LAST day of its expiry month. `nowMs` is injected
 * so the rule is testable and never depends on the device clock at import time.
 */
export function isExpiryValid(value: string, nowMs: number): boolean {
  const parsed = parseExpiry(value);
  if (!parsed) return false;
  const now = new Date(nowMs);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (parsed.year < currentYear) return false;
  if (parsed.year === currentYear && parsed.month < currentMonth) return false;
  return true;
}

/** 3 or 4 digits (Amex uses 4; the spec accepts 3–4 for every brand). */
export function isCvcValid(value: string): boolean {
  return /^\d{3,4}$/.test(digitsOnly(value));
}

/** A plausible cardholder name: at least two characters, letters/spaces. */
export function isHolderNameValid(value: string): boolean {
  const trimmed = (value ?? '').trim();
  return trimmed.length >= 2 && /^[\p{L}\p{M} .'-]+$/u.test(trimmed);
}

export type CardField = 'number' | 'expiry' | 'cvc' | 'name';

export interface CardFormValues {
  number: string;
  expiry: string;
  cvc: string;
  name: string;
}

export interface CardValidationResult {
  valid: boolean;
  brand: CardBrand;
  last4: string;
  errors: Partial<Record<CardField, string>>;
}

/**
 * Validate the whole form. Each message is a translation KEY the form renders,
 * so no English is hardcoded here. An empty form returns four errors and never
 * throws.
 */
export function validateCardForm(values: CardFormValues, nowMs: number): CardValidationResult {
  const digits = digitsOnly(values.number);
  const brand = detectCardBrand(digits);
  const errors: Partial<Record<CardField, string>> = {};

  if (!luhnCheck(digits)) errors.number = 'pay_card_err_number';
  if (!isExpiryValid(values.expiry, nowMs)) errors.expiry = 'pay_card_err_expiry';
  if (!isCvcValid(values.cvc)) errors.cvc = 'pay_card_err_cvc';
  if (!isHolderNameValid(values.name)) errors.name = 'pay_card_err_name';

  return {
    valid: Object.keys(errors).length === 0,
    brand,
    last4: digits.slice(-4),
    errors,
  };
}

/** `•••• 4242` — the ONLY way a card is ever shown after entry. */
export function maskLast4(last4: string | null | undefined): string {
  const digits = digitsOnly(last4 ?? '').slice(-4);
  if (digits.length === 0) return '••••';
  return `•••• ${digits}`;
}

/** Brand label for a chip/row (brands are proper nouns, so not translated). */
export function brandLabel(brand: CardBrand): string {
  if (brand === 'visa') return 'Visa';
  if (brand === 'mastercard') return 'Mastercard';
  if (brand === 'amex') return 'American Express';
  if (brand === 'discover') return 'Discover';
  return 'Card';
}
