/**
 * pricePoints.ts — the ONE money module for Part 4.
 *
 * EVERY price on screen goes through this file: EUR in integer cents, credit
 * points at the documented 1 point = €0.10, and the rounding rule frozen in
 * constants/pricing.ts (cents → points, HALF UP to whole points).
 *
 * No floats for money: an amount string is parsed to integer cents once and all
 * arithmetic is on integers. Formatting uses Intl for the user's locale
 * (de-DE, et-EE, lv-LV, lt-LT, en-GB) and falls back to a plain "€30.00" when
 * Intl rejects a locale, so a screen can never render "NaN" or an empty price.
 *
 * Negative amounts are real (a deduction or a refund reversal) and keep their
 * sign; the points figure follows the sign.
 */

import { CENTS_PER_POINT } from '../constants/pricing';

/** App language codes → BCP 47 locales used for number formatting. */
export const LANGUAGE_LOCALES: Record<string, string> = {
  en: 'en-GB',
  de: 'de-DE',
  et: 'et-EE',
  lv: 'lv-LV',
  lt: 'lt-LT',
};

/** The Intl locale for an app language (defaults to en-GB). */
export function localeFor(language: string | null | undefined): string {
  if (!language) return 'en-GB';
  return LANGUAGE_LOCALES[language] ?? 'en-GB';
}

/**
 * A money string or number as integer cents, or null when unreadable.
 *
 * Accepts "30", "30.00", "30,00", "1.234,56", "€30.00", "-5.00" and rounds to
 * the nearest cent (half up on the digit). Never returns a float.
 */
export function amountToCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Math.round(value * 100);
  }
  const cleaned = value.replace(/[€$\s\u00a0\u202f]/g, '').trim();
  if (cleaned.length === 0 || !/^-?[\d.,]*$/.test(cleaned)) return null;
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  if (unsigned === '' || unsigned === '.' || unsigned === ',') return null;

  const lastDot = unsigned.lastIndexOf('.');
  const lastComma = unsigned.lastIndexOf(',');
  const separator = Math.max(lastDot, lastComma);
  const whole = (separator === -1 ? unsigned : unsigned.slice(0, separator)).replace(/[.,]/g, '');
  const fraction = separator === -1 ? '' : unsigned.slice(separator + 1);
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  if (whole === '' && fraction === '') return null;

  const wholeValue = Number(whole || '0');
  if (!Number.isSafeInteger(wholeValue)) return null;
  const cents = Number((fraction + '00').slice(0, 2));
  const third = fraction.length > 2 ? Number(fraction[2]) : 0;
  // HALF UP: 0.005 rounds to 1 cent, 0.004 down.
  const roundUp = third >= 5;
  const total = wholeValue * 100 + cents + (roundUp ? 1 : 0);
  if (!Number.isSafeInteger(total)) return null;
  return negative ? -total : total;
}

/**
 * Integer cents → whole credit points, rounded HALF UP.
 * 99 → 10, 94 → 9, 95 → 10, 0 → 0, -99 → -10.
 */
export function centsToPoints(cents: number | null | undefined): number | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return null;
  const sign = cents < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(Math.round(cents)) / CENTS_PER_POINT);
}

/** Whole points → exact euro cents (1 point = €0.10). */
export function pointsToCents(points: number | null | undefined): number | null {
  if (typeof points !== 'number' || !Number.isFinite(points)) return null;
  return Math.round(points) * CENTS_PER_POINT;
}

/** The points for an amount string/number, or null when unreadable. */
export function amountToPoints(value: string | number | null | undefined): number | null {
  return centsToPoints(amountToCents(value));
}

/** `€30.00` — locale-aware, always two decimals, sign kept. */
export function formatEuro(cents: number | null | undefined, locale = 'en-GB'): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return '—';
  const value = Math.round(cents) / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    const sign = value < 0 ? '-' : '';
    return `${sign}€${Math.abs(value).toFixed(2)}`;
  }
}

/**
 * `€30` for whole euros, `€30.50` when there are cents — the SAME visible
 * output the app's older per-screen helpers printed, now locale-aware.
 */
export function formatEuroAdaptive(cents: number | null | undefined, locale = 'en-GB'): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return '—';
  const value = Math.round(cents) / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    const sign = value < 0 ? '-' : '';
    const abs = Math.abs(value);
    const tail = Math.round(abs * 100) % 100 === 0 ? String(Math.round(abs)) : abs.toFixed(2);
    return `${sign}€${tail}`;
  }
}

/** An amount string/number → adaptive euro text, or null when unreadable. */
export function formatEuroAmount(
  value: string | number | null | undefined,
  locale = 'en-GB'
): string | null {
  const cents = amountToCents(value);
  return cents === null ? null : formatEuroAdaptive(cents, locale);
}

/** `300 pts` (locale-aware grouping, sign kept). `—` for an unknown value. */
export function formatPoints(points: number | null | undefined, locale = 'en-GB', suffix = 'pts'): string {
  if (typeof points !== 'number' || !Number.isFinite(points)) return '—';
  const value = Math.round(points);
  let number: string;
  try {
    number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
  } catch {
    number = String(value);
  }
  const trimmed = suffix.trim().length > 0 ? `${number} ${suffix}` : number;
  return trimmed;
}

/** `€30.00/h · 300 pts/h` style suffix support. */
export const PER_HOUR_SUFFIX = '/h';

export interface PriceParts {
  cents: number;
  points: number;
  euro: string;
  pointsLabel: string;
}

/**
 * Both representations of an amount, formatted for a locale.
 * Returns null when the amount cannot be read — callers render nothing at all.
 * `trimCents` keeps whole euros whole ("€30", not "€30.00").
 */
export function priceParts(
  value: string | number | null | undefined,
  locale = 'en-GB',
  suffix = 'pts',
  options: { trimCents?: boolean } = {}
): PriceParts | null {
  const cents = amountToCents(value);
  if (cents === null) return null;
  const points = centsToPoints(cents);
  if (points === null) return null;
  return {
    cents,
    points,
    euro: options.trimCents ? formatEuroAdaptive(cents, locale) : formatEuro(cents, locale),
    pointsLabel: formatPoints(points, locale, suffix),
  };
}

/**
 * A real range: `€30.00/h – €60.00/h · 300 – 600 pts/h`.
 * Never invents an average; identical bounds collapse to a single price.
 */
export function rangeParts(
  from: string | number | null | undefined,
  to: string | number | null | undefined,
  locale = 'en-GB',
  options: { perHour?: boolean; suffix?: string } = {}
): { euro: string; points: string } | null {
  const low = amountToCents(from);
  const high = amountToCents(to);
  if (low === null && high === null) return null;
  const suffix = options.suffix ?? 'pts';
  const hour = options.perHour ? PER_HOUR_SUFFIX : '';

  if (low !== null && high !== null && low !== high) {
    return {
      euro: `${formatEuro(low, locale)}${hour} – ${formatEuro(high, locale)}${hour}`,
      points: `${formatPoints(centsToPoints(low), locale, '')} – ${formatPoints(centsToPoints(high), locale, suffix)}${hour}`,
    };
  }
  const single = low ?? high;
  return {
    euro: `${formatEuro(single, locale)}${hour}`,
    points: `${formatPoints(centsToPoints(single), locale, suffix)}${hour}`,
  };
}

/** Sum a list of amounts in integer cents (unreadable rows are skipped). */
export function sumAmounts(values: readonly (string | number | null | undefined)[]): number {
  let total = 0;
  for (const value of values) {
    const cents = amountToCents(value);
    if (cents !== null) total += cents;
  }
  return total;
}
