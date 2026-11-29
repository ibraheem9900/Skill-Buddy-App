/**
 * bidRanking.ts — the CLIENT side of bidding: order, top 3, filters.
 *
 * The ranking is the BACKEND's: `total_score` descending, ties broken by the
 * earlier `created_at` (then id, so the order never flickers). The app NEVER
 * recomputes the formula — the internal score components (distance_score,
 * star_rating_score, badge_tier_score, total_score) are not displayed anywhere.
 *
 * "Recommended" = the backend's recommended group, first 3 by total_score, and
 * filled up from the next best offers when the backend recommends fewer than 3.
 */

export interface BidProviderSummary {
  id: string | number;
  name?: string | null;
  profile_photo_url?: string | null;
  star_rating?: number | null;
  badge_count?: number | null;
  badge_tier?: string | null;
  credibility_score?: number | null;
  total_jobs_completed?: number | null;
}

export interface BidLike {
  /** The API's bids carry numeric ids; fixtures may use strings. Never rendered. */
  id: string | number;
  provider?: BidProviderSummary | null;
  offered_price?: string | number | null;
  total_eta_minutes?: number | null;
  status?: string | null;
  /** Numeric string per the API schema; never rendered from this module. */
  distance_km?: string | number | null;
  total_score?: number | null;
  is_recommended?: boolean | null;
  is_favourite?: boolean | null;
  created_at?: string | null;
}

export const RECOMMENDED_COUNT = 3;

/** The badge tiers the backend uses, weakest → strongest. Unknown tiers sort last. */
export const BADGE_TIER_ORDER = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'];

function scoreOf(bid: BidLike): number {
  const score = bid.total_score;
  return typeof score === 'number' && Number.isFinite(score) ? score : Number.NEGATIVE_INFINITY;
}

function createdOf(bid: BidLike): number {
  const ms = Date.parse(bid.created_at ?? '');
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

/** Backend order: score desc, then created_at asc, then id — stable and total. */
export function rankBids<T extends BidLike>(bids: readonly T[]): T[] {
  return [...bids].sort((a, b) => {
    const byScore = scoreOf(b) - scoreOf(a);
    if (Number.isFinite(byScore) && byScore !== 0) return byScore;
    const byCreated = createdOf(a) - createdOf(b);
    if (byCreated !== 0 && Number.isFinite(byCreated)) return byCreated;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * The Recommended row: the backend's recommended bids first (ranked), then the
 * next best of the others until 3 — never more, never a duplicate.
 */
export function recommendedTop<T extends BidLike>(bids: readonly T[]): T[] {
  const ranked = rankBids(bids);
  const marked = ranked.filter((bid) => bid.is_recommended === true);
  const rest = ranked.filter((bid) => bid.is_recommended !== true);
  return [...marked, ...rest].slice(0, RECOMMENDED_COUNT);
}

/* ── Filters ─────────────────────────────────────────────────────────────── */

export type RatingFloor = 'ANY' | '3.5' | '4.0' | '4.5';
export type DistanceLimit = 'ANY' | '1' | '3' | '5' | '10';
export type BadgeFilter = 'ANY' | 'HAS_ANY' | 'BRONZE' | 'SILVER' | 'GOLD' | 'PLATINUM';

export const RATING_OPTIONS: { key: RatingFloor; min: number | null }[] = [
  { key: 'ANY', min: null },
  { key: '3.5', min: 3.5 },
  { key: '4.0', min: 4 },
  { key: '4.5', min: 4.5 },
];

export const DISTANCE_OPTIONS: { key: DistanceLimit; km: number | null }[] = [
  { key: 'ANY', km: null },
  { key: '1', km: 1 },
  { key: '3', km: 3 },
  { key: '5', km: 5 },
  { key: '10', km: 10 },
];

export const BADGE_OPTIONS: BadgeFilter[] = ['ANY', 'HAS_ANY', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];

export interface BidFilters {
  minPriceCents: number | null;
  maxPriceCents: number | null;
  rating: RatingFloor;
  distance: DistanceLimit;
  badge: BadgeFilter;
  favouritesOnly: boolean;
}

export const EMPTY_FILTERS: BidFilters = {
  minPriceCents: null,
  maxPriceCents: null,
  rating: 'ANY',
  distance: 'ANY',
  badge: 'ANY',
  favouritesOnly: false,
};

function parseCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) : null;
  const parsed = Number.parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
}

/** distance_km (numeric string or number) → kilometres, or null when unreadable. */
function parseKm(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const km = typeof value === 'number' ? value : Number.parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(km) && km >= 0 ? km : null;
}

function tierIndex(tier: string | null | undefined): number {
  if (!tier) return -1;
  return BADGE_TIER_ORDER.indexOf(tier.trim().toUpperCase());
}

/** Client-side filter over the bids already loaded (the screen's only filtering). */
export function filterBids<T extends BidLike>(bids: readonly T[], filters: BidFilters): T[] {
  const minRating = RATING_OPTIONS.find((option) => option.key === filters.rating)?.min ?? null;
  const maxKm = DISTANCE_OPTIONS.find((option) => option.key === filters.distance)?.km ?? null;
  const tierFloor = filters.badge === 'ANY' || filters.badge === 'HAS_ANY' ? -1 : tierIndex(filters.badge);

  return bids.filter((bid) => {
    if (filters.favouritesOnly && bid.is_favourite !== true) return false;

    const cents = parseCents(bid.offered_price);
    if (filters.minPriceCents !== null && (cents === null || cents < filters.minPriceCents)) return false;
    if (filters.maxPriceCents !== null && (cents === null || cents > filters.maxPriceCents)) return false;

    if (minRating !== null) {
      const rating = bid.provider?.star_rating;
      if (typeof rating !== 'number' || rating < minRating) return false;
    }

    if (maxKm !== null) {
      // The API types distance_km as a numeric STRING, fixtures use numbers:
      // both are read here, and an unreadable value can never match a limit.
      const distance = parseKm(bid.distance_km);
      if (distance === null || distance > maxKm) return false;
    }

    if (filters.badge === 'HAS_ANY') {
      if (!((bid.provider?.badge_count ?? 0) > 0)) return false;
    } else if (tierFloor >= 0) {
      if (tierIndex(bid.provider?.badge_tier) < tierFloor) return false;
    }

    return true;
  });
}

/** How many filter groups are active (drives the badge on the filter button). */
export function activeFilterCount(filters: BidFilters): number {
  let count = 0;
  if (filters.minPriceCents !== null || filters.maxPriceCents !== null) count += 1;
  if (filters.rating !== 'ANY') count += 1;
  if (filters.distance !== 'ANY') count += 1;
  if (filters.badge !== 'ANY') count += 1;
  if (filters.favouritesOnly) count += 1;
  return count;
}

/**
 * "N new bids, tap to update": true when bids arrived that are not in the list
 * on screen AND the user is not at the top. The list is never reordered under
 * the finger; the pill applies them on tap.
 */
export function incomingBidCount(
  visibleIds: readonly (string | number)[],
  fetched: readonly BidLike[]
): number {
  const known = new Set(visibleIds.map(String));
  return fetched.filter((bid) => !known.has(String(bid.id))).length;
}

/** A readable duration from the API's minutes: `2 h 30 min`, `45 min`. */

export function formatDurationMinutes(minutes: number | null | undefined, labels: { h: string; min: string }): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return null;
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} ${labels.min}`;
  if (rest === 0) return `${hours} ${labels.h}`;
  return `${hours} ${labels.h} ${rest} ${labels.min}`;
}
