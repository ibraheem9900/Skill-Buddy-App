/**
 * reputation.ts — the Pilot's "Your reputation" card values (boss's item 8).
 *
 * THE FIELDS ARE ALREADY REAL: GET /api/v1/providers/profile
 * (ProviderProfileResponse) returns `star_rating` (number, 0–5 star scale — the
 * bids API shows 4.8), `total_reviews` (integer), `badge_count` (integer) and
 * `credibility_score` (integer, no documented upper bound — displayed exactly
 * as the server sends it). There is NO `badge_tier` in the live schema, so the
 * card shows the count and omits the tier; the backend patch asks for it.
 *
 * NOTHING IS INVENTED: a zero rating with no reviews renders the honest
 * "No rating yet" state, and a missing credibility score renders "—".
 */

export interface ReputationProfile {
  star_rating?: number | null;
  total_reviews?: number | null;
  badge_count?: number | null;
  badge_tier?: string | null;
  credibility_score?: number | null;
}

export const REPUTATION_PLACEHOLDER = '—';

/** 4.8 → "4.8"; 5 → "5.0"; out of range → null (never a fake value). */
export function formatRating(value: number | string | null | undefined): string | null {
  const parsed = typeof value === 'number' ? value : Number(value ?? Number.NaN);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 5) return null;
  return parsed.toFixed(1);
}

/** A count formatted the way the rest of the profile formats counts. */
export function formatReputationCount(value: number | null | undefined): string {
  const parsed = typeof value === 'number' ? value : Number(value ?? Number.NaN);
  if (!Number.isFinite(parsed) || parsed < 0) return REPUTATION_PLACEHOLDER;
  return Math.trunc(parsed).toLocaleString('en-US');
}

export interface ReputationView {
  /** "4.8", or null when there is no usable rating. */
  rating: string | null;
  /** The number of reviews, formatted, or null when unknown. */
  reviews: string | null;
  /** Badge count, always a string ("0" is honest). */
  badges: string;
  /** The tier name when the API provides one (it does not, today). */
  badgeTier: string | null;
  /** Credibility score, or "—" when the API has not sent one. */
  credibility: string;
}

/** Everything the card renders, from the provider profile (nulls tolerated). */
export function buildReputationView(
  profile: ReputationProfile | null | undefined
): ReputationView {
  const reviewsCount =
    typeof profile?.total_reviews === 'number' && Number.isFinite(profile.total_reviews)
      ? Math.max(0, Math.trunc(profile.total_reviews))
      : null;
  const rating = formatRating(profile?.star_rating);
  const tier =
    typeof profile?.badge_tier === 'string' && profile.badge_tier.trim().length > 0
      ? profile.badge_tier.trim()
      : null;
  return {
    rating: rating !== null && (reviewsCount === null || reviewsCount > 0) ? rating : null,
    reviews: reviewsCount !== null ? formatReputationCount(reviewsCount) : null,
    badges: formatReputationCount(profile?.badge_count ?? 0),
    badgeTier: tier,
    credibility:
      profile?.credibility_score === null || profile?.credibility_score === undefined
        ? REPUTATION_PLACEHOLDER
        : formatReputationCount(profile.credibility_score),
  };
}
