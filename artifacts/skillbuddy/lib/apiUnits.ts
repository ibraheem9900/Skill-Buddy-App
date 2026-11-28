/**
 * apiUnits.ts
 *
 * Unit conversions for the values the SkillBuddy API sends as SCALED or
 * STRING quantities. Pure: no React, no axios, no Intl except the optional
 * locale-aware formatters, which take the locale as a parameter.
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 * The live API mixes units (verified against /openapi.json on 2026-11-24):
 *   offered_price / distance_km   decimal STRING, EUR / kilometres
 *   acceptance_rate               integer, PERCENT (0–100)
 *   response_time_avg             integer, MINUTES
 *   remaining_bidding_seconds     integer, seconds
 * A screen must never do `Number(price)` inline: a null, an empty string or a
 * decimal comma all become NaN and render as "NaN". Every conversion goes
 * through one of these functions, which return `null` instead of a bad number.
 */

/** A whole number of cents → a euro amount with at most 2 decimals. */
export function euroFromCents(cents: number | null | undefined): number | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return null;
  return Math.round(cents) / 100;
}

/** A whole number of metres → kilometres (1 decimal is enough for a card). */
export function kmFromMetres(metres: number | null | undefined): number | null {
  if (typeof metres !== 'number' || !Number.isFinite(metres) || metres < 0) return null;
  return Math.round(metres / 100) / 10;
}

/** The three units a humanised duration can land on. */
export type DurationUnit = 'second' | 'minute' | 'hour';

export interface HumanDuration {
  /** Already rounded for display (whole seconds / minutes / hours). */
  amount: number;
  unit: DurationUnit;
}

/**
 * Seconds → the unit a person would say out loud.
 *   < 60 s      → whole seconds (1..59)
 *   < 60 min    → whole minutes (1..59)
 *   otherwise   → hours, one decimal (`2.5`)
 * A negative or non-finite value is `null` (unknown), never 0.
 */
export function humanizeSeconds(seconds: number | null | undefined): HumanDuration | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 60) return { amount: Math.round(seconds), unit: 'second' };
  if (seconds < 3600) return { amount: Math.round(seconds / 60), unit: 'minute' };
  return { amount: Math.round((seconds / 3600) * 10) / 10, unit: 'hour' };
}

/** Seconds → whole minutes, rounded up (`90 s` is "2 min" for an ETA). */
export function minutesFromSeconds(seconds: number | null | undefined): number | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  return Math.ceil(seconds / 60);
}

/** Whole minutes → `m:ss` for a live countdown (never negative). */
export function countdownClock(totalSeconds: number | null | undefined): string {
  const safe =
    typeof totalSeconds === 'number' && Number.isFinite(totalSeconds)
      ? Math.max(0, Math.floor(totalSeconds))
      : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

/**
 * A euro amount for display in the app's locale (`€25.50`), or null when the
 * caller has nothing usable. `raw` accepts the API's decimal string too, so a
 * BidResponse.offered_price can be passed straight in.
 */
export function formatEuro(
  raw: string | number | null | undefined,
  locale: string,
  options: { maximumFractionDigits?: number } = {}
): string | null {
  const value = decimalOf(raw);
  if (value === null) return null;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: options.maximumFractionDigits ?? 2,
    }).format(value);
  } catch {
    return null;
  }
}

/** A distance for display: kilometres above 1 km, metres below (`350 m`). */
export function formatDistance(
  metres: number | null | undefined,
  locale: string
): string | null {
  if (typeof metres !== 'number' || !Number.isFinite(metres) || metres < 0) return null;
  const km = metres / 1000;
  const value = km >= 1 ? km : metres;
  const unit = km >= 1 ? 'kilometer' : 'meter';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      maximumFractionDigits: km >= 10 ? 0 : 1,
    }).format(value);
  } catch {
    return null;
  }
}

/**
 * A decimal from either a JSON number or the API's decimal string.
 * Only a plain `-?\d+(\.\d+)?` shape is accepted: "abc", "" and "," are null,
 * so a malformed row shows nothing instead of NaN.
 */
export function decimalOf(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
