/**
 * bidsAdapter.ts
 *
 * The ONE place where a raw `BidResponse` (GET /api/v1/jobs/{job_id}/bids) is
 * turned into what the Bids screen and the Provider details sheet render.
 *
 * Neither screen reads a raw API field any more: they ask this module, so the
 * same offer cannot be shown two different ways in the card and in the sheet.
 *
 * ── WHY EVERY PARSER IS DEFENSIVE ──────────────────────────────────────────
 * The schema types money and distance as unconstrained decimal STRINGS, and the
 * Swagger generator's own example prints a 600-digit price. A bid with an
 * absurd, empty or negative value must never crash the list nor print "€NaN":
 * `adaptPrice` returns null and the UI shows "—" / omits the value.
 *
 * ── UNITS (from the live schema, 2026-11-24) ───────────────────────────────
 *   offered_price      decimal string, EUR, whole booking, ≤ 2 decimals
 *   distance_km        decimal string, KILOMETRES, nullable (null = unknown)
 *   acceptance_rate    integer, sourced from the provider snapshot — shown as a
 *                      percentage (0–100) because that is the only reading that
 *                      matches the "out of 100" scores the API already returns
 *   response_time_avg  integer MINUTES (0/absent = no history → "No data yet")
 *   star_rating        number, one decimal
 *
 * Pure: no React, no axios, no translations. The caller supplies the localised
 * fallback name; every other label is either a number, a formatted money/
 * distance string, or an i18n KEY for the screen to translate.
 */

import type { BidResponse, BidStatus, JobBidsResponse } from '@/types';
import { stripProposedTimeLine, arrivalsFromBid, type BidTaskWindow } from '@/lib/bidTimes';
import { parseBidDistance, parseBidPrice, bidStatusLabelKey } from '@/lib/bid';
import { initialsFor } from '@/lib/profileDisplay';

/** €100,000 — above this the value is a generator artefact, not an offer. */
export const MAX_BID_CENTS = 10_000_000;

/** The app's locales, in the order their decimal separator matters. */
const COMMA_DECIMAL = new Set(['de', 'et', 'lv', 'lt']);

export interface AdaptedPrice {
  /** Integer cents, safe for arithmetic. Null when the raw value is unusable. */
  cents: number | null;
  /** "€5" / "€5.50" (or "5,50 €" for the comma locales). Null when unusable. */
  label: string | null;
}

/**
 * offered_price → cents + display label.
 *
 * Accepted input: a decimal string or a number. Rejected (all → null, and a
 * NON-SENSITIVE warning is logged): empty, non-numeric, negative, more than
 * €100,000, or more than 2 decimals after rounding.
 *
 * The cent value is what the rest of the app should use; the label is only for
 * display, and it keeps the cents when they are not zero ("€5.50") because a
 * quote with cents must not be rounded on screen.
 */
export function adaptPrice(raw: string | number | null | undefined): AdaptedPrice {
  if (raw === null || raw === undefined || raw === '') return { cents: null, label: null };
  const value = parseBidPrice(raw);
  if (value === null || value <= 0) {
    warnOnce('price rejected', raw);
    return { cents: null, label: null };
  }
  const cents = Math.round(value * 100);
  if (cents > MAX_BID_CENTS) {
    warnOnce('price above ceiling', raw);
    return { cents: null, label: null };
  }
  return { cents, label: formatCents(cents, 'en') };
}

/**
 * Integer cents → money for the given locale.
 * en → "€5.50"; de/et/lv/lt → "5,50 €" (the convention lib/bid already uses).
 */
export function formatCents(cents: number | null, locale: string): string | null {
  if (typeof cents !== 'number' || !Number.isInteger(cents) || cents < 0) return null;
  const whole = Math.floor(cents / 100);
  const remainder = cents % 100;
  const decimalSeparator = COMMA_DECIMAL.has(locale) ? ',' : '.';
  const tail = remainder === 0 ? '' : `${decimalSeparator}${String(remainder).padStart(2, '0')}`;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return COMMA_DECIMAL.has(locale) ? `${grouped}${tail} €` : `€${grouped}${tail}`;
}

/**
 * distance_km → "30 m" under one kilometre, otherwise "1.2 km".
 * Null/negative/absurd → null (the row is omitted rather than showing 0).
 */
export function adaptDistance(raw: string | null | undefined, locale: string): string | null {
  // The API's decimal strings are unconstrained, and a row really can arrive
  // padded ("000…0.16"). Stripping the leading zeros is what keeps that value
  // readable instead of being rejected by the length guard as absurd.
  const normalised =
    typeof raw === 'string' ? raw.trim().replace(/^(-?)0+(?=\d)/, '$1') : raw;
  const km = parseBidDistance(normalised);
  if (km === null) return null;
  const decimal = COMMA_DECIMAL.has(locale) ? ',' : '.';
  if (km < 1) {
    const metres = Math.round(km * 1000);
    return `${metres} m`;
  }
  const rounded = Math.round(km * 10) / 10;
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : String(rounded).replace('.', decimal);
  return `${text} km`;
}

/**
 * profile_photo_url → an absolute HTTPS URL or null.
 *
 * The schema only says "string|null", so a relative storage key is possible.
 * This app never renders a relative URL (it would silently load nothing):
 * `http://` is upgraded to `https://`, anything not absolute is dropped and the
 * initial-letter avatar is used instead.
 */
export function adaptAvatarUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  if (url.length === 0) return null;
  if (url.startsWith('https://')) return url;
  if (url.startsWith('http://')) return `https://${url.slice('http://'.length)}`;
  return null;
}

/** A status we can label. Unknown casing/values fall back to UNKNOWN. */
export function adaptStatus(raw: string | null | undefined): BidStatus | 'UNKNOWN' {
  const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  switch (value) {
    case 'PENDING':
    case 'ACCEPTED':
    case 'REJECTED':
    case 'WITHDRAWN':
    case 'EXPIRED':
      return value;
    default:
      return 'UNKNOWN';
  }
}

/** The i18n key for a status, or null for an unknown value (shown neutrally). */
export function adaptStatusLabelKey(raw: string | null | undefined): string | null {
  const status = adaptStatus(raw);
  if (status === 'UNKNOWN') return null;
  return bidStatusLabelKey(status);
}

export interface AdaptedBid {
  id: number;
  jobId: number;
  providerId: number;
  /** Provider name, or the caller's localised fallback. */
  name: string;
  /** Initial-letter avatar fallback (always available). */
  avatarInitial: string;
  /** Absolute HTTPS photo URL, or null → show the initial. */
  avatarUrl: string | null;
  priceCents: number | null;
  priceLabel: string | null;
  distanceLabel: string | null;
  ratingLabel: string | null;
  badgesCount: number | null;
  jobsCompleted: number | null;
  acceptancePercent: number | null;
  /** Minutes; null means "no history yet" (0 is treated as no data). */
  responseMinutes: number | null;
  status: BidStatus | 'UNKNOWN';
  statusLabelKey: string | null;
  isPending: boolean;
  submittedIso: string | null;
  /** The provider's own words, technical line stripped; null when empty. */
  message: string | null;
}

/**
 * One API bid → the UI model. Never throws on a malformed row.
 *
 * `fallbackName` is the caller's translated "SkillBuddy" placeholder, so this
 * module stays free of i18n.
 */
export function adaptBid(
  bid: BidResponse,
  locale: string,
  fallbackName: string
): AdaptedBid {
  const provider = bid.provider ?? ({} as BidResponse['provider']);
  const rawName = typeof provider.name === 'string' ? provider.name.trim() : '';
  const name = rawName.length > 0 ? rawName : fallbackName;
  const price = adaptPrice(bid.offered_price);
  const status = adaptStatus(bid.status);
  const responseMinutes =
    typeof provider.response_time_avg === 'number' && provider.response_time_avg > 0
      ? Math.round(provider.response_time_avg)
      : null;
  const acceptance =
    typeof provider.acceptance_rate === 'number' &&
    Number.isFinite(provider.acceptance_rate) &&
    provider.acceptance_rate >= 0
      ? Math.min(100, Math.round(provider.acceptance_rate))
      : null;
  const text = stripProposedTimeLine(bid.message).trim();

  return {
    id: bid.id,
    jobId: bid.job_id,
    providerId: typeof provider.id === 'number' ? provider.id : 0,
    name,
    avatarInitial: initialsFor(rawName.length > 0 ? rawName : name) || '?',
    avatarUrl: adaptAvatarUrl(provider.profile_photo_url),
    priceCents: price.cents,
    priceLabel: price.cents === null ? null : formatCents(price.cents, locale),
    distanceLabel: adaptDistance(bid.distance_km, locale),
    ratingLabel:
      typeof provider.star_rating === 'number' && Number.isFinite(provider.star_rating)
        ? provider.star_rating.toFixed(1)
        : null,
    badgesCount:
      typeof provider.badge_count === 'number' && provider.badge_count >= 0
        ? Math.round(provider.badge_count)
        : null,
    jobsCompleted:
      typeof provider.total_jobs_completed === 'number' && provider.total_jobs_completed >= 0
        ? Math.round(provider.total_jobs_completed)
        : null,
    acceptancePercent: acceptance,
    responseMinutes,
    status,
    statusLabelKey: adaptStatusLabelKey(bid.status),
    isPending: status === 'PENDING',
    submittedIso: typeof bid.created_at === 'string' && bid.created_at.length > 0 ? bid.created_at : null,
    message: text.length > 0 ? text : null,
  };
}

/** One arrival row for the card/sheet: the day NUMBER and the time. */
export interface AdaptedArrival {
  key: string;
  /** 1-based day number — always rendered as "Day N", never "Task N". */
  dayNumber: number;
  minutes: number;
  /** The job day's date when the schedule could supply it. */
  day: Date | null;
}

/**
 * milestones → one row per day. Uses the API's own `sequence` (a job day's
 * number) via lib/bidTimes, and the job's task windows only to attach the DATE.
 * Sorted, de-duplicated, malformed entries dropped.
 */
export function adaptArrivals(
  bid: BidResponse,
  tasks: BidTaskWindow[] = []
): AdaptedArrival[] {
  const seen = new Set<string>();
  return arrivalsFromBid(bid)
    .filter((entry) => Number.isFinite(entry.minutes))
    .sort((a, b) => a.taskNumber - b.taskNumber || a.minutes - b.minutes)
    .map((entry) => {
      const task = tasks.find((item) => item.number === entry.taskNumber);
      return {
        key: `${entry.taskNumber}-${entry.minutes}`,
        dayNumber: entry.taskNumber,
        minutes: entry.minutes,
        day: task?.day ?? null,
      };
    })
    .filter((row) => {
      if (seen.has(row.key)) return false;
      seen.add(row.key);
      return true;
    });
}

export interface BidGroups {
  recommended: BidResponse[];
  otherOffers: BidResponse[];
  /** Shortlisted offers that are NOT already in the two groups above. */
  favouritesOnly: BidResponse[];
  /** The server's own count — never the array lengths. */
  total: number;
}

/**
 * The three groups the screen renders, de-duplicated BY ID with `recommended`
 * winning (the schema states favourites also appear in recommended/other_offers,
 * so without this a shortlisted offer would be drawn twice).
 */
export function groupBids(response: JobBidsResponse | null | undefined): BidGroups {
  if (!response) return { recommended: [], otherOffers: [], favouritesOnly: [], total: 0 };
  const seen = new Set<number>();
  const take = (list: BidResponse[] | undefined) => {
    const out: BidResponse[] = [];
    for (const bid of list ?? []) {
      if (!bid || typeof bid.id !== 'number' || seen.has(bid.id)) continue;
      seen.add(bid.id);
      out.push(bid);
    }
    return out;
  };
  const recommended = take(response.recommended);
  const otherOffers = take(response.other_offers);
  const favouritesOnly = take(response.favourites);
  return {
    recommended,
    otherOffers,
    favouritesOnly,
    total: typeof response.total_bids === 'number' ? response.total_bids : 0,
  };
}

/* ── warnings ─────────────────────────────────────────────────────────────── */

const warned = new Set<string>();

/**
 * A malformed value is skipped and noted ONCE per reason+shape: no personal
 * data, no message text, no provider id — just enough to find the row.
 */
function warnOnce(reason: string, raw: unknown): void {
  const shape = typeof raw;
  const key = `${reason}:${shape}`;
  if (warned.has(key)) return;
  warned.add(key);
  // eslint-disable-next-line no-console
  console.warn(`[bidsAdapter] skipped ${reason} (${shape})`);
}

/** Test-only: clear the once-per-shape warning cache. */
export function resetAdapterWarnings(): void {
  warned.clear();
}

/**
 * Feature flag for the Bids screen's data source.
 *
 * TRUE (default): GET /api/v1/jobs/{job_id}/bids, the real endpoint.
 * FALSE: the local demo offers in lib/bidsDemo, so the screen can still be
 * worked on without a session. Nothing else in the app reads this flag.
 */
export const USE_REAL_BIDS_API = true;
